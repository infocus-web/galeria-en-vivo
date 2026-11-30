'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { CLIENT_COOKIE, findClientEvents, getClientEvent, getClientEvents, hashClientPass, leerSesionCliente, signClient } from '@/lib/client';
import { Resend } from 'resend';
import { PLANES, albumStatus, planPrice } from '@/lib/album';
import { BUCKET, borrarArchivos, broadcast, db, getPrintOrder, printSizesOf, siteUrl, toClient, type PhotoRow } from '@/lib/server';

const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 60 * 60 * 24 * 60,
};

export async function clientLogin(_: unknown, form: FormData) {
  const user = String(form.get('user') || '');
  const eventos = await findClientEvents(user, String(form.get('pass') || ''));
  if (!eventos.length) {
    await new Promise((r) => setTimeout(r, 800));
    // Se devuelve el usuario para que no tenga que escribirlo de nuevo
    return { error: 'Usuario o clave incorrectos.', user };
  }
  const ids = eventos.map((e) => e.id);
  (await cookies()).set(CLIENT_COOKIE, signClient(ids[0], ids), COOKIE_OPTS);
  // Con varios eventos elige cuál ver; con uno solo entra directo
  redirect(ids.length > 1 ? '/cliente/eventos' : '/cliente/fotos');
}

/** El cliente con varios eventos pasa a mirar otro (sin volver a poner la clave). */
export async function elegirEventoCliente(form: FormData) {
  const ses = await leerSesionCliente();
  if (!ses) redirect('/cliente');
  const id = String(form.get('id') || '');
  if (!ses.ids.includes(id)) redirect('/cliente/eventos');
  (await cookies()).set(CLIENT_COOKIE, signClient(id, ses.ids), COOKIE_OPTS);
  redirect('/cliente/fotos');
}

export async function clientLogout() {
  (await cookies()).delete(CLIENT_COOKIE);
  redirect('/cliente');
}

/** Trae la foto solo si pertenece al evento de la sesión. */
async function ownPhoto(id: string) {
  const ev = await getClientEvent();
  if (!ev) redirect('/cliente');
  const { data } = await db()
    .from('gv_photos')
    .select('id,event_id,thumb_path,web_path,hd_path,hd_drive_id,width,height,color,original_name,hidden,to_print,print_size,print_qty,created_at')
    .eq('id', id)
    .eq('event_id', ev.id)
    .maybeSingle();
  return (data as PhotoRow | null) ?? null;
}

export async function setHidden(id: string, hidden: boolean) {
  const p = await ownPhoto(id);
  if (!p) return;
  await db().from('gv_photos').update({ hidden }).eq('id', id);
  // Avisa al instante a los celulares conectados
  if (hidden) await broadcast(p.event_id, 'borrada', { id });
  else await broadcast(p.event_id, 'foto', toClient(p));
  revalidatePath('/cliente/fotos');
}

export async function setToPrint(id: string, toPrint: boolean) {
  const p = await ownPhoto(id);
  if (!p) return;
  // Al elegirla arranca siempre en 1 copia del primer tamaño (no hereda lo de una selección anterior)
  const ev = await getClientEvent();
  const extra = toPrint && ev ? { print_qty: 1, print_size: printSizesOf(ev)[0] } : {};
  await db().from('gv_photos').update({ to_print: toPrint, ...extra }).eq('id', id);
  revalidatePath('/cliente/fotos');
}

export async function setPrintOptions(id: string, size: string, qty: number) {
  const ev = await getClientEvent();
  if (!ev) redirect('/cliente');
  const sizes = printSizesOf(ev);
  const s = sizes.includes(size) ? size : sizes[0];
  const q = Math.max(1, Math.min(99, Math.round(qty) || 1));
  await db().from('gv_photos').update({ print_size: s, print_qty: q }).eq('id', id).eq('event_id', ev.id);
  // Sin esto la pantalla vuelve al tamaño anterior al terminar la acción (useOptimistic)
  revalidatePath('/cliente/fotos');
}

/** El cliente confirma el pedido: queda registrado y le llega un mail al fotógrafo. */
/**
 * A quién avisar de un pedido: al fotógrafo dueño del evento, con link a su panel.
 * Los eventos de Infocus (el admin de la plataforma) o sin fotógrafo siguen yendo a PRINT_NOTIFY_EMAIL y /admin.
 */
async function destinoPedido(eventId: string, fotografoId?: string | null) {
  const sb = db();
  if (fotografoId) {
    const [{ data: f }, { data: adm }] = await Promise.all([
      sb.from('fotografos').select('email').eq('id', fotografoId).maybeSingle(),
      sb.from('admins').select('user_id').eq('user_id', fotografoId).maybeSingle(),
    ]);
    if (f?.email && !adm) return { to: [f.email as string], panel: `${siteUrl()}/panel/eventos/${eventId}` };
  }
  const to = (process.env.PRINT_NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
  return { to: to.length ? to : null, panel: `${siteUrl()}/admin/${eventId}` };
}

export async function sendPrintOrder() {
  const ev = await getClientEvent();
  if (!ev) redirect('/cliente');
  const { items, porTamano, copias } = await getPrintOrder(ev.id, printSizesOf(ev));
  if (!items.length) return { ok: false, error: 'No marcaste ninguna foto para imprimir.', number: 0 };

  // Guardar el pedido como registro (número correlativo por evento)
  const sb = db();
  const { data: last } = await sb
    .from('gv_print_orders')
    .select('number')
    .eq('event_id', ev.id)
    .order('number', { ascending: false })
    .limit(1)
    .maybeSingle();
  const number = ((last?.number as number) || 0) + 1;
  const { error: insErr } = await sb.from('gv_print_orders').insert({
    event_id: ev.id,
    number,
    items: items.map((i) => ({ id: i.id, name: i.name, thumb: i.thumb, size: i.size, qty: i.qty })),
    total_photos: items.length,
    total_copies: copias,
  });
  if (insErr) return { ok: false, error: 'No se pudo guardar el pedido. Probá de nuevo.', number: 0 };

  // Vaciar la selección para que pueda armar un pedido nuevo
  await sb
    .from('gv_photos')
    .update({ to_print: false, print_size: null, print_qty: 1 })
    .eq('event_id', ev.id)
    .eq('to_print', true);
  await sb.from('gv_events').update({ print_sent_at: new Date().toISOString() }).eq('id', ev.id);

  const { to, panel } = await destinoPedido(ev.id, ev.fotografo_id);
  const key = process.env.RESEND_API_KEY;
  if (to && key) {
    const resumen = porTamano.map(([s, n]) => `${n} × ${s}`).join(' · ');
    const filas = items
      .map(
        (i) =>
          `<tr><td style="padding:6px"><img src="${i.thumb}" width="90" style="border-radius:4px;display:block"></td>` +
          `<td style="padding:6px;font:14px Arial">${i.name}</td><td style="padding:6px;font:14px Arial">${i.size}</td>` +
          `<td style="padding:6px;font:14px Arial;text-align:center">${i.qty}</td></tr>`
      )
      .join('');
    try {
      await new Resend(key).emails.send({
        from: process.env.PRINT_FROM_EMAIL || 'Galería en vivo <galeria@halofineartlab.com>',
        to,
        subject: `Pedido #${number} de impresión · ${ev.name} · ${copias} copias`,
        text:
          `${ev.name}: ${items.length} fotos, ${copias} copias (${resumen}).\n\n` +
          items.map((i) => `${i.name} — ${i.size} × ${i.qty}`).join('\n') +
          `\n\nPanel: ${panel}`,
        html:
          `<div style="font:15px Arial;color:#222"><h2 style="font-weight:400">Pedido #${number} de impresión · ${ev.name}</h2>` +
          `<p><b>${items.length}</b> fotos · <b>${copias}</b> copias — ${resumen}</p>` +
          `<table style="border-collapse:collapse"><tr style="text-align:left;color:#888;font:12px Arial">` +
          `<th></th><th style="padding:6px">Foto</th><th style="padding:6px">Tamaño</th><th style="padding:6px">Cant.</th></tr>${filas}</table>` +
          `<p style="margin-top:18px"><a href="${panel}">Ver en el panel</a></p></div>`,
      });
    } catch {
      // si el mail falla, el pedido igual queda guardado y visible en el panel
    }
  }
  revalidatePath('/cliente/fotos');
  return { ok: true, error: null, number };
}

export async function deleteForever(id: string) {
  const p = await ownPhoto(id);
  if (!p) return;
  await db().from('gv_photos').delete().eq('id', id);
  await borrarArchivos([p]);
  await broadcast(p.event_id, 'borrada', { id });
  revalidatePath('/cliente/fotos');
}

/** Arma el cobro en Mercado Pago y devuelve el link de pago. */
export async function startRenewal(plan: 'mes' | 'anio') {
  const ev = await getClientEvent();
  if (!ev) return { url: null, error: 'Tu sesión venció. Volvé a entrar.' };
  if (albumStatus(ev).estado === 'archivado') return { url: null, error: 'Este álbum ya fue borrado.' };
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return { url: null, error: 'El pago online todavía no está habilitado. Escribile al fotógrafo.' };
  const p = PLANES[plan] ? plan : 'mes';
  const amount = planPrice(ev, p);

  const sb = db();
  const { data: row, error } = await sb
    .from('gv_payments')
    .insert({ event_id: ev.id, plan: p, months: PLANES[p].months, amount })
    .select('id')
    .single();
  if (error || !row) return { url: null, error: 'No se pudo iniciar el pago. Probá de nuevo.' };

  const base = siteUrl();
  const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: [
        {
          id: `album-${p}`,
          title: `Álbum online «${ev.name}» · ${PLANES[p].label}`,
          quantity: 1,
          unit_price: amount,
          currency_id: 'ARS',
        },
      ],
      external_reference: row.id,
      notification_url: `${base}/api/pago/webhook`,
      back_urls: {
        success: `${base}/cliente/fotos?pago=ok`,
        pending: `${base}/cliente/fotos?pago=pendiente`,
        failure: `${base}/cliente/fotos?pago=error`,
      },
      auto_return: 'approved',
      statement_descriptor: 'GALERIA FOTOS',
    }),
  });
  if (!r.ok) return { url: null, error: 'Mercado Pago no respondió. Probá de nuevo en un rato.' };
  const pref = (await r.json()) as { id: string; init_point: string };
  await sb.from('gv_payments').update({ mp_preference_id: pref.id }).eq('id', row.id);
  return { url: pref.init_point, error: null };
}

export type EstadoClave = { error?: string; ok?: boolean } | null;

/** El cliente cambia su clave: tiene que poner la actual (por si dejó la sesión abierta en otra compu). */
export async function cambiarClaveCliente(_: EstadoClave, form: FormData): Promise<EstadoClave> {
  const ev = await getClientEvent();
  if (!ev) redirect('/cliente');
  const actual = String(form.get('actual') || '');
  const nueva = String(form.get('nueva') || '');
  if (nueva.length < 6) return { error: 'La clave nueva tiene que tener al menos 6 caracteres.' };
  if (nueva !== String(form.get('repetir') || '')) return { error: 'Las dos claves nuevas no coinciden.' };
  // La clave es la misma para todos sus eventos: se cambia en todos los que tenían la actual
  const suyos = (await getClientEvents())?.eventos ?? [ev];
  const conActual = suyos.filter(
    (e) => (e as typeof e & { client_pass_hash?: string | null }).client_pass_hash === hashClientPass(actual, e.id)
  );
  if (!conActual.some((e) => e.id === ev.id)) {
    await new Promise((r) => setTimeout(r, 800));
    return { error: 'La clave actual no es correcta.' };
  }
  for (const e of conActual) {
    await db().from('gv_events').update({ client_pass_hash: hashClientPass(nueva, e.id) }).eq('id', e.id);
  }
  return { ok: true };
}
