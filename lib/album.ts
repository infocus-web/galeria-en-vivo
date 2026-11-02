import 'server-only';
import { Resend } from 'resend';
import { BUCKET, borrarArchivos, db, siteUrl, type EventRow } from '@/lib/server';

/** Vigencia del álbum online: incluido, renovación por Mercado Pago, gracia y borrado. */
export const INCLUDED_DAYS = 60;
export const DAY = 24 * 60 * 60 * 1000;

export type AlbumStatus = {
  /** activo: online · por_vencer: quedan 15 días o menos · vencido: en período de gracia · archivado: fotos borradas */
  estado: 'activo' | 'por_vencer' | 'vencido' | 'archivado';
  vence: Date;
  borra: Date;
  /** días hasta el vencimiento (negativo si ya venció) */
  dias: number;
  /** días hasta el borrado definitivo */
  diasBorrado: number;
};

export function albumStatus(ev: EventRow, now = Date.now()): AlbumStatus {
  const vence = new Date(ev.expires_at || new Date(new Date(ev.created_at).getTime() + INCLUDED_DAYS * DAY));
  const borra = new Date(vence.getTime() + (ev.grace_days ?? 30) * DAY);
  const dias = Math.ceil((vence.getTime() - now) / DAY);
  const diasBorrado = Math.ceil((borra.getTime() - now) / DAY);
  const estado = ev.archived_at ? 'archivado' : dias <= 0 ? 'vencido' : dias <= 15 ? 'por_vencer' : 'activo';
  return { estado, vence, borra, dias, diasBorrado };
}

export function fechaLarga(d: Date) {
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
}

export function pesos(n: number) {
  return `$${n.toLocaleString('es-AR')}`;
}

export const PLANES = {
  mes: { months: 1, label: '1 mes' },
  anio: { months: 12, label: '1 año' },
} as const;
export type Plan = keyof typeof PLANES;

export function planPrice(ev: EventRow, plan: Plan) {
  return plan === 'mes' ? (ev.price_month ?? 5000) : (ev.price_year ?? 45000);
}

/** Suma meses desde el vencimiento (o desde hoy si ya venció). Reinicia los avisos. */
export async function extendAlbum(eventId: string, months: number) {
  const sb = db();
  const { data } = await sb.from('gv_events').select('*').eq('id', eventId).maybeSingle();
  if (!data) return null;
  const ev = data as EventRow;
  if (ev.archived_at) return null;
  const base = new Date(Math.max(Date.now(), new Date(ev.expires_at || Date.now()).getTime()));
  base.setMonth(base.getMonth() + months);
  await sb.from('gv_events').update({ expires_at: base.toISOString(), reminders_sent: [] }).eq('id', eventId);
  return base;
}

/** Consulta un pago en Mercado Pago y, si está aprobado, extiende el álbum (una sola vez). */
export async function applyMpPayment(paymentId: string) {
  const token = process.env.MP_ACCESS_TOKEN;
  if (!token || !/^\d+$/.test(paymentId)) return { ok: false as const };
  const r = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!r.ok) return { ok: false as const };
  const pay = (await r.json()) as { status: string; external_reference?: string; transaction_amount?: number };
  const ref = pay.external_reference || '';
  if (!/^[0-9a-f-]{36}$/.test(ref)) return { ok: false as const };

  const sb = db();
  const { data: row } = await sb.from('gv_payments').select('*').eq('id', ref).maybeSingle();
  if (!row) return { ok: false as const };
  if (pay.status !== 'approved') {
    if (!row.applied) await sb.from('gv_payments').update({ status: pay.status, mp_payment_id: paymentId }).eq('id', ref);
    return { ok: false as const, status: pay.status };
  }
  if ((pay.transaction_amount ?? 0) < row.amount) return { ok: false as const };

  // Marca aplicado de forma atómica: solo una llamada (webhook o regreso) extiende
  const { data: claimed } = await sb
    .from('gv_payments')
    .update({ applied: true, status: 'aprobado', mp_payment_id: paymentId })
    .eq('id', ref)
    .eq('applied', false)
    .select('id')
    .maybeSingle();
  if (claimed) {
    const hasta = await extendAlbum(row.event_id, row.months);
    await notifyPablo(
      `Renovación pagada · ${row.months === 12 ? '1 año' : `${row.months} mes`}`,
      `Se acreditó un pago de ${pesos(row.amount)} por el álbum. Nuevo vencimiento: ${hasta ? fechaLarga(hasta) : '—'}.\n\n${siteUrl()}/admin/${row.event_id}`
    );
  }
  return { ok: true as const };
}

function mailer() {
  const key = process.env.RESEND_API_KEY;
  return key ? new Resend(key) : null;
}
const FROM = () => process.env.PRINT_FROM_EMAIL || 'Galería en vivo <galeria@halofineartlab.com>';
const PABLO = () => (process.env.PRINT_NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean);

export async function notifyPablo(subject: string, text: string) {
  const m = mailer();
  if (!m || !PABLO().length) return;
  try {
    await m.emails.send({ from: FROM(), to: PABLO(), subject, text });
  } catch {}
}

/** Mail al cliente. Si un evento viejo no tiene el mail del cliente, le llega al fotógrafo. */
export async function mailCliente(ev: EventRow, subject: string, parrafos: string[]) {
  const m = mailer();
  if (!m) return;
  let to = ev.client_email ? [ev.client_email] : [];
  if (!to.length && ev.fotografo_id) {
    const { data: f } = await db().from('fotografos').select('email').eq('id', ev.fotografo_id).maybeSingle();
    if (f?.email) to = [f.email as string];
  }
  if (!to.length) return;
  const link = `${siteUrl()}/cliente`;
  const html =
    `<div style="font:15px/1.5 Arial;color:#222;max-width:520px">` +
    `<h2 style="font-weight:400">${ev.name}</h2>` +
    parrafos.map((p) => `<p>${p}</p>`).join('') +
    `<p style="margin:22px 0"><a href="${link}" style="background:#4a8fb8;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none">Entrar a mi galería</a></p>` +
    `<p style="color:#888;font-size:13px">Entrá con tu usuario y clave. Desde ahí podés descargar gratis todas tus fotos en HD o renovar el álbum.</p></div>`;
  try {
    await m.emails.send({
      from: FROM(),
      to,
      subject,
      html,
      text: parrafos.join('\n\n').replace(/<[^>]+>/g, '') + `\n\n${link}`,
    });
  } catch {}
}

/** Borra todas las fotos del evento del almacenamiento y deja el evento archivado. */
export async function purgeAlbum(eventId: string) {
  const sb = db();
  for (;;) {
    const { data: photos } = await sb.from('gv_photos').select('id,thumb_path,web_path,hd_path,hd_drive_id').eq('event_id', eventId).limit(500);
    if (!photos?.length) break;
    await borrarArchivos(photos);
    await sb.from('gv_photos').delete().in('id', photos.map((p) => p.id));
  }
  await sb.from('gv_events').update({ archived_at: new Date().toISOString(), active: false }).eq('id', eventId);
}
