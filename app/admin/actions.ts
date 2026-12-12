'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { BUCKET, borrarArchivos, broadcast, db, printSizesOf, publicUrl, siteUrl, type EventRow } from '@/lib/server';
import { hashClientPass } from '@/lib/client';
import { esAdmin, fotografoActual, panelEvento, requireAccesoEvento } from '@/lib/acceso';
import { filasDesdeBase, preciosBaseDe } from '@/lib/preciosBase';
import { estadoConexion } from '@/lib/mp';
import { albumStatus } from '@/lib/album';

/** Cada acción vuelve a chequear la sesión (no alcanza con el middleware). */
async function requireAdmin() {
  if (!(await esAdmin())) redirect('/admin/login');
}

/** Refresca el panel del evento en las dos direcciones (admin y fotógrafo). */
function revalidarEvento(id: string) {
  revalidatePath(`/admin/${id}`);
  revalidatePath(`/panel/eventos/${id}`);
  // Menú, inicio, ventas y pedidos de la plataforma muestran datos de todos los eventos
  revalidatePath('/panel', 'layout');
}

/** Fotógrafo de Infocus (el admin de la plataforma): dueño de los eventos que se crean desde /admin. */
async function fotografoDelAdmin() {
  const { data } = await db().from('admins').select('user_id').limit(1).maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}

export async function login(_: unknown, form: FormData) {
  const pass = String(form.get('password') || '');
  if (!process.env.ADMIN_PASSWORD) return { error: 'Falta configurar ADMIN_PASSWORD en Vercel.' };
  if (pass !== process.env.ADMIN_PASSWORD) {
    await new Promise((r) => setTimeout(r, 800));
    return { error: 'Contraseña incorrecta.' };
  }
  (await cookies()).set(ADMIN_COOKIE, await adminToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect('/admin');
}

export async function logout() {
  (await cookies()).delete(ADMIN_COOKIE);
  redirect('/admin/login');
}

function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/** Eventos online a la vez (sin contar los de venta) para el plan Gratis. */
const EVENTOS_GRATIS = 3;

function randomSuffix() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => abc[b % abc.length]).join('');
}

export async function createEvent(_: unknown, form: FormData) {
  // Desde /admin (contraseña) o un fotógrafo aprobado desde su panel. Se decide por el panel que
  // mandó el formulario: con las dos sesiones abiertas, lo creado en /panel es del fotógrafo.
  const desdePanel = form.get('desde') === 'panel';
  const admin = !desdePanel && (await esAdmin());
  const fotografo = admin ? null : await fotografoActual();
  if (!admin && fotografo?.estado !== 'aprobado') return { error: 'Tu cuenta todavía no está habilitada para crear eventos.' };
  // Conectar Mercado Pago es obligatorio para usar la plataforma, aunque el evento no venda fotos
  if (!admin && fotografo && !(await estadoConexion(fotografo.id)).conectado)
    return { error: 'Para crear eventos primero conectá tu Mercado Pago en Mi estudio.' };
  // Plan Gratis: hasta EVENTOS_GRATIS eventos online a la vez sin venta (los de venta no cuentan)
  if (!admin && fotografo && fotografo.plan !== 'pro' && String(form.get('modo') || 'libre') !== 'venta') {
    const { data: suyos } = await db().from('gv_events').select('*').eq('fotografo_id', fotografo.id).is('archived_at', null).neq('modo', 'venta');
    const online = ((suyos ?? []) as EventRow[]).filter((e) => ['activo', 'por_vencer'].includes(albumStatus(e).estado)).length;
    if (online >= EVENTOS_GRATIS)
      return {
        error: `En el plan Gratis podés tener hasta ${EVENTOS_GRATIS} eventos online a la vez sin venta. Para crear otro, elegí «Venta» en este evento, esperá a que venza uno o pasate al plan Pro (pedilo desde Ayuda).`,
      };
  }
  const name = String(form.get('name') || '').trim();
  const subtitle = String(form.get('subtitle') || '').trim() || null;
  if (!name) return { error: 'Poné el nombre del evento.' };
  // El mail del cliente es obligatorio: los avisos de vencimiento le llegan a él, no a la plataforma
  const clientEmail = String(form.get('client_email') || '').trim().toLowerCase();
  const mailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clientEmail);
  if (!admin && !mailOk) return { error: 'Poné el mail de quien te contrató: le llegan los avisos de vencimiento del álbum.' };

  // Sufijo al azar: el link no se puede adivinar aunque sepan el nombre del evento
  // Qué hacen los invitados con las fotos: se elige al crear, porque la venta tiene que estar
  // activa antes de subir fotos (así llegan con marca de agua).
  const modoForm = String(form.get('modo') || 'libre');
  const modo = (['ver', 'libre', 'venta'].includes(modoForm) ? modoForm : 'libre') as 'ver' | 'libre' | 'venta';
  const fotografoId = fotografo ? fotografo.id : await fotografoDelAdmin();

  const slug = `${slugify(name) || 'evento'}-${randomSuffix()}`;
  const sb = db();
  const { data, error } = await sb
    .from('gv_events')
    .insert({
      name,
      subtitle,
      slug,
      theme: String(form.get('theme') || 'oscuro'),
      fotografo_id: fotografoId,
      client_email: mailOk ? clientEmail : null,
      modo,
      ...(modo !== 'libre' && { allow_download: false }),
    })
    .select('id,print_sizes')
    .single();
  if (error) return { error: error.message };
  // En venta arranca con los precios habituales del estudio (Mi estudio → Precios de venta)
  if (modo === 'venta') {
    const base = await preciosBaseDe(fotografoId);
    if (base) {
      const filas = filasDesdeBase(data.id, base, printSizesOf(data as { print_sizes?: string | null }));
      if (filas.length) await sb.from('gv_precios').insert(filas);
    }
  }
  redirect(panelEvento(data.id, admin));
}

export async function updateEvent(id: string, _: unknown, form: FormData) {
  const { admin } = await requireAccesoEvento(id);
  const sb = db();
  const patch: Record<string, unknown> = {
    name: String(form.get('name') || '').trim(),
    subtitle: String(form.get('subtitle') || '').trim() || null,
    theme: ['claro', 'celeste'].includes(String(form.get('theme'))) ? String(form.get('theme')) : 'oscuro',
    sort_order: ['asc', 'manual'].includes(String(form.get('sort_order'))) ? String(form.get('sort_order')) : 'desc',
    allow_download: form.get('allow_download') === 'on',
    allow_share: form.get('allow_share') === 'on',
    active: form.get('active') === 'on',
  };
  const email = String(form.get('client_email') || '').trim().toLowerCase();
  const mailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
  // Obligatorio para el fotógrafo; el admin lo puede dejar vacío
  if (!admin && !mailOk) return { error: 'Poné el mail de quien te contrató: le llegan los avisos de vencimiento del álbum.', ok: false };
  patch.client_email = mailOk ? email : null;
  const pm = parseInt(String(form.get('price_month') || ''), 10);
  const py = parseInt(String(form.get('price_year') || ''), 10);
  // Los precios de renovación los define solo el admin (todavía no está decidido para la plataforma)
  if (admin && pm > 0) patch.price_month = pm;
  if (admin && py > 0) patch.price_year = py;
  const clientUser = String(form.get('client_user') || '').trim();
  const clientPass = String(form.get('client_pass') || '');
  patch.client_user = clientUser || null;
  if (!clientUser) patch.client_pass_hash = null;
  else if (clientPass) patch.client_pass_hash = hashClientPass(clientPass, id);

  if (!patch.name) return { error: 'El nombre no puede quedar vacío.', ok: false };
  // En venta o solo ver, la descarga gratis queda apagada aunque se marque la casilla
  const { data: modoActual } = await sb.from('gv_events').select('modo').eq('id', id).maybeSingle();
  if (modoActual && modoActual.modo !== 'libre') patch.allow_download = false;

  const logo = form.get('logo');
  if (logo instanceof File && logo.size > 0) {
    if (!logo.type.startsWith('image/')) return { error: 'El logo tiene que ser una imagen (PNG, SVG, JPG).', ok: false };
    const ext = (logo.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `logos/${id}-${Date.now()}.${ext}`;
    const { error } = await sb.storage
      .from(BUCKET)
      .upload(path, logo, { contentType: logo.type, cacheControl: '31536000', upsert: false });
    if (error) return { error: `No se pudo subir el logo: ${error.message}`, ok: false };
    patch.logo_path = path;
  } else if (form.get('remove_logo') === 'on') {
    patch.logo_path = null;
  }

  const cover = form.get('cover');
  if (cover instanceof File && cover.size > 0) {
    if (!cover.type.startsWith('image/')) return { error: 'La portada tiene que ser una imagen.', ok: false };
    const path = `portadas/${id}-${Date.now()}.${(cover.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    const { error } = await sb.storage
      .from(BUCKET)
      .upload(path, cover, { contentType: cover.type, cacheControl: '31536000', upsert: false });
    if (error) return { error: `No se pudo subir la portada: ${error.message}`, ok: false };
    patch.cover_path = path;
  } else if (form.get('remove_cover') === 'on') {
    patch.cover_path = null;
  }

  const { error } = await sb.from('gv_events').update(patch).eq('id', id);
  if (error) return { error: error.message, ok: false };

  await broadcast(id, 'evento', {
    allowDownload: patch.allow_download,
    allowShare: patch.allow_share,
    active: patch.active,
  });
  revalidarEvento(id);
  return { error: null, ok: true };
}

export async function deletePhoto(form: FormData) {
  const id = String(form.get('id'));
  const sb = db();
  const { data } = await sb.from('gv_photos').select('event_id,thumb_path,web_path,hd_path,hd_drive_id').eq('id', id).maybeSingle();
  if (!data) return;
  await requireAccesoEvento(data.event_id);
  await sb.from('gv_photos').delete().eq('id', id);
  await borrarArchivos([data]);
  await broadcast(data.event_id, 'borrada', { id });
  revalidarEvento(data.event_id);
}

export type EstadoBorrar = { error?: string } | null;

export async function deleteEvent(_: EstadoBorrar, form: FormData): Promise<EstadoBorrar> {
  const id = String(form.get('id'));
  const { admin } = await requireAccesoEvento(id);
  if (String(form.get('confirm') || '').trim().toUpperCase() !== 'BORRAR') return { error: 'Escribí BORRAR para confirmar.' };
  const sb = db();
  const { data: ev } = await sb.from('gv_events').select('logo_path').eq('id', id).maybeSingle();
  if (!ev) return { error: 'El evento ya no existe.' };

  // Las ventas cobradas son registro contable: con ventas así el evento no se borra (la base lo impide).
  // Las que nunca se cobraron (pendientes o rechazadas) se borran junto con el evento.
  const { count: cobradas } = await sb
    .from('gv_ventas')
    .select('id', { count: 'exact', head: true })
    .eq('event_id', id)
    .in('estado', ['aprobado', 'reintegrado']);
  if (cobradas)
    return {
      error: `Este evento tiene ${cobradas} ${cobradas === 1 ? 'venta cobrada' : 'ventas cobradas'} y no se puede borrar, para no perder el registro de los pagos. Podés ocultarlo destildando «Visible».`,
    };
  const { error: errVentas } = await sb.from('gv_ventas').delete().eq('event_id', id).in('estado', ['pendiente', 'rechazado']);
  if (errVentas) return { error: `No se pudieron borrar las ventas sin cobrar: ${errVentas.message}` };

  // Borra los archivos de a tandas
  for (;;) {
    const { data: photos } = await sb.from('gv_photos').select('id,thumb_path,web_path,hd_path,hd_drive_id').eq('event_id', id).limit(500);
    if (!photos?.length) break;
    await borrarArchivos(photos);
    const { error } = await sb.from('gv_photos').delete().in('id', photos.map((p) => p.id));
    if (error) return { error: `No se pudieron borrar las fotos: ${error.message}` };
  }
  if (ev.logo_path) await sb.storage.from(BUCKET).remove([ev.logo_path]);
  const { error } = await sb.from('gv_events').delete().eq('id', id);
  if (error) return { error: `No se pudo borrar el evento: ${error.message}` };
  await broadcast(id, 'evento', { active: false, allowDownload: false, allowShare: false });
  revalidatePath('/admin');
  revalidatePath('/panel', 'layout');
  redirect(admin && form.get('desde') !== 'panel' ? '/admin' : '/panel');
}

/** Evento al que pertenece un pedido, después de chequear el acceso. */
async function eventoDelPedido(id: string) {
  const { data } = await db().from('gv_print_orders').select('event_id').eq('id', id).maybeSingle();
  if (!data) return null;
  await requireAccesoEvento(data.event_id);
  return data.event_id as string;
}

export async function setOrderStatus(form: FormData) {
  const id = String(form.get('id'));
  const eventId = await eventoDelPedido(id);
  if (!eventId) return;
  const status = form.get('status') === 'impreso' ? 'impreso' : 'pendiente';
  await db().from('gv_print_orders').update({ status }).eq('id', id);
  revalidarEvento(eventId);
}

export async function deleteOrder(form: FormData) {
  const id = String(form.get('id'));
  const eventId = await eventoDelPedido(id);
  if (!eventId) return;
  await db().from('gv_print_orders').delete().eq('id', id);
  revalidarEvento(eventId);
}

/** Extiende el álbum a mano (pago en efectivo, cortesía, etc.) o fija una fecha de vencimiento. */
export async function extendEvent(form: FormData) {
  await requireAdmin();
  const id = String(form.get('id'));
  const fecha = String(form.get('fecha') || '');
  const months = parseInt(String(form.get('months') || '0'), 10);
  const sb = db();
  if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    // fin del día en Argentina
    await sb.from('gv_events').update({ expires_at: `${fecha}T23:59:00-03:00`, reminders_sent: [] }).eq('id', id).is('archived_at', null);
  } else if (months > 0 && months <= 36) {
    const { extendAlbum } = await import('@/lib/album');
    await extendAlbum(id, months);
    await sb.from('gv_payments').insert({ event_id: id, plan: 'manual', months, amount: 0, status: 'manual', applied: true });
  }
  revalidatePath(`/admin/${id}`);
  revalidatePath('/admin');
}

/** Aprobar, suspender o cambiar de plan a un fotógrafo. Con la service role el trigger proteger_campos_fotografo lo deja pasar. */
export async function cambiarFotografo(form: FormData) {
  await requireAdmin();
  const id = String(form.get('id'));
  const estado = String(form.get('estado') || '');
  const plan = String(form.get('plan') || '');
  const patch: Record<string, string> = {};
  if (['pendiente', 'aprobado', 'suspendido'].includes(estado)) patch.estado = estado;
  if (['gratis', 'pro'].includes(plan)) patch.plan = plan;
  if (!Object.keys(patch).length) return;

  const sb = db();
  const { data: antes } = await sb.from('fotografos').select('estado,email,nombre').eq('id', id).maybeSingle();
  if (!antes) return;
  await sb.from('fotografos').update(patch).eq('id', id);

  // Aviso por mail la primera vez que se aprueba la cuenta
  const key = process.env.RESEND_API_KEY;
  if (patch.estado === 'aprobado' && antes.estado === 'pendiente' && key) {
    const panel = `${siteUrl()}/panel`;
    const nombre = String(antes.nombre).replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
    try {
      const { Resend } = await import('resend');
      await new Resend(key).emails.send({
        from: process.env.PRINT_FROM_EMAIL || 'Galería en vivo <galeria@halofineartlab.com>',
        to: [antes.email as string],
        subject: 'Tu cuenta de Fotos en vivo está aprobada',
        text: `Hola ${antes.nombre}:\n\nYa podés crear tus eventos y compartir las fotos en vivo con tus invitados.\n\nEntrá a tu panel: ${panel}`,
        html:
          `<div style="font:15px Arial;color:#222"><p>Hola ${nombre}:</p>` +
          `<p>Ya podés crear tus eventos y compartir las fotos en vivo con tus invitados.</p>` +
          `<p style="margin-top:18px"><a href="${panel}">Entrar a mi panel</a></p></div>`,
      });
    } catch {
      // si el mail falla, la cuenta igual queda aprobada
    }
  }
  revalidatePath('/admin/fotografos');
  revalidatePath('/admin');
  revalidatePath('/panel', 'layout');
}

/** Primer nombre libre para una foto que se suma como nueva: DSC_1234-2, DSC_1234-3… */
async function nombreLibre(eventId: string, base: string) {
  const { data } = await db()
    .from('gv_photos')
    .select('original_name')
    .eq('event_id', eventId)
    .like('original_name', `${base.replace(/[\\%_]/g, '\\$&')}-%`);
  const usados = new Set((data ?? []).map((r) => r.original_name as string));
  let n = 2;
  while (usados.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/**
 * Foto retocada en espera (se reexportó con el mismo número de cámara): el fotógrafo decide.
 * - reemplazar: la original toma la imagen nueva en el mismo lugar (conserva selección e impresión)
 * - nueva: se suma a la galería como otra foto (DSC_1234-2) y la original queda igual
 * - descartar: se borra la versión nueva
 */
export async function resolverReexportada(form: FormData) {
  const id = String(form.get('id') || '');
  const accion = String(form.get('accion') || '');
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['reemplazar', 'nueva', 'descartar'].includes(accion)) return;
  const sb = db();
  const { data: r } = await sb.from('gv_reexportadas').select('*').eq('id', id).maybeSingle();
  if (!r) return;
  await requireAccesoEvento(r.event_id);
  // Se saca de la espera antes de tocar nada: si llegan dos clics juntos, sigue uno solo
  const { data: tomada } = await sb.from('gv_reexportadas').delete().eq('id', id).select('id');
  if (!tomada?.length) return;
  const { data: orig } = await sb
    .from('gv_photos')
    .select('id,thumb_path,web_path,hd_path,hd_drive_id,original_name,tomada_at,created_at')
    .eq('id', r.photo_id)
    .maybeSingle();
  const imagen = {
    thumb_path: r.thumb_path,
    web_path: r.web_path,
    width: r.width,
    height: r.height,
    color: r.color,
    hd_path: r.hd_path,
    hd_drive_id: r.hd_drive_id,
    hd_original: !!r.hd_original,
    con_marca: r.con_marca,
  };
  // Si algo falla, la foto vuelve a quedar en espera
  const devolver = async () => {
    await sb.from('gv_reexportadas').insert(r);
  };

  if (accion === 'descartar') {
    await borrarArchivos([r]);
    // Esa versión ya se vio: la subida automática no la vuelve a mandar
    if (orig) await sb.from('gv_photos').update({ fuente: r.fuente }).eq('id', orig.id);
  } else if (accion === 'reemplazar' && orig) {
    const tomada = r.tomada_at ?? orig.tomada_at ?? null;
    const { error } = await sb.from('gv_photos').update({ ...imagen, fuente: r.fuente, tomada_at: tomada }).eq('id', orig.id);
    if (error) {
      await devolver();
      throw new Error(error.message);
    }
    await borrarArchivos([orig]);
    await broadcast(r.event_id, 'reemplazada', {
      id: orig.id,
      thumb: publicUrl(r.thumb_path),
      web: publicUrl(r.web_path),
      w: r.width,
      h: r.height,
      color: r.color || '#222',
      name: orig.original_name,
      at: orig.created_at,
      tomada,
    });
  } else {
    // «nueva» (o «reemplazar» si la original ya no existe)
    const nombre = orig ? await nombreLibre(r.event_id, r.original_name) : r.original_name;
    const { data: row, error } = await sb
      .from('gv_photos')
      .insert({ id: r.id, event_id: r.event_id, ...imagen, original_name: nombre, tomada_at: r.tomada_at ?? orig?.tomada_at ?? null })
      .select('id,created_at')
      .single();
    if (error) {
      await devolver();
      throw new Error(error.message);
    }
    if (orig) await sb.from('gv_photos').update({ fuente: r.fuente }).eq('id', orig.id);
    await broadcast(r.event_id, 'foto', {
      id: row.id,
      thumb: publicUrl(r.thumb_path),
      web: publicUrl(r.web_path),
      w: r.width,
      h: r.height,
      color: r.color || '#222',
      name: nombre,
      at: row.created_at,
      tomada: r.tomada_at ?? orig?.tomada_at ?? null,
    });
  }
  revalidarEvento(r.event_id);
}

/** Borra varias fotos de un evento de una vez (modo «Seleccionar» del panel). */
export async function deletePhotos(eventId: string, ids: string[]) {
  await requireAccesoEvento(eventId);
  const lista = ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 2000);
  if (!lista.length) return { borradas: 0 };
  const sb = db();
  let borradas = 0;
  // De a tandas: Storage y PostgREST tienen límites por pedido
  for (let i = 0; i < lista.length; i += 200) {
    const tanda = lista.slice(i, i + 200);
    // Solo fotos de este evento: los ids de otro evento se ignoran
    const { data } = await sb.from('gv_photos').select('id,thumb_path,web_path,hd_path,hd_drive_id').eq('event_id', eventId).in('id', tanda);
    if (!data?.length) continue;
    await sb.from('gv_photos').delete().in('id', data.map((p) => p.id));
    await borrarArchivos(data);
    await Promise.all(data.map((p) => broadcast(eventId, 'borrada', { id: p.id })));
    borradas += data.length;
  }
  revalidarEvento(eventId);
  return { borradas };
}

/** convertir: cuántas fotos ya subidas hay que pasar a marca de agua antes de que el evento quede en venta. */
export type EstadoVenta = { error?: string; ok?: boolean; convertir?: number } | null;

/**
 * Modo del evento (solo ver / descarga libre / venta) y sus precios.
 * Las fotos que se suban con el evento en venta llegan con marca de agua. Si ya había fotos limpias,
 * el evento queda en su modo anterior (sin descarga) hasta que el panel termina de ponerles la marca
 * con /api/evento/[id]/marca, que recién ahí lo pasa a venta.
 */
export async function guardarVenta(eventId: string, _: EstadoVenta, form: FormData): Promise<EstadoVenta> {
  await requireAccesoEvento(eventId);
  const sb = db();
  const { data: ev } = await sb.from('gv_events').select('modo,print_sizes').eq('id', eventId).maybeSingle();
  if (!ev) return { error: 'No existe el evento.' };

  const modo = ['ver', 'libre', 'venta'].includes(String(form.get('modo'))) ? (String(form.get('modo')) as 'ver' | 'libre' | 'venta') : 'libre';
  let convertir = 0;
  if (modo === 'venta' && ev.modo !== 'venta') {
    const { count } = await sb.from('gv_photos').select('id', { count: 'exact', head: true }).eq('event_id', eventId).eq('con_marca', false);
    convertir = count ?? 0;
  }

  const pesos = (v: FormDataEntryValue | null) => {
    const n = parseInt(String(v ?? '').replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const filas: { event_id: string; tipo: string; cantidad: number | null; tamano: string | null; precio: number }[] = [];
  const foto = pesos(form.get('precio_foto'));
  if (foto) filas.push({ event_id: eventId, tipo: 'foto', cantidad: null, tamano: null, precio: foto });
  const cants = form.getAll('paquete_cant');
  const precs = form.getAll('paquete_precio');
  const vistas = new Set<number>();
  cants.forEach((c, i) => {
    const cantidad = parseInt(String(c), 10);
    const precio = pesos(precs[i]);
    if (cantidad >= 2 && cantidad <= 500 && precio && !vistas.has(cantidad)) {
      vistas.add(cantidad);
      filas.push({ event_id: eventId, tipo: 'paquete', cantidad, tamano: null, precio });
    }
  });
  const todas = pesos(form.get('precio_todas'));
  if (todas) filas.push({ event_id: eventId, tipo: 'todas', cantidad: null, tamano: null, precio: todas });
  for (const t of printSizesOf(ev as { print_sizes?: string | null })) {
    const p = pesos(form.get(`copia_${t}`));
    if (p) filas.push({ event_id: eventId, tipo: 'copia', cantidad: null, tamano: t, precio: p });
  }

  if (modo === 'venta' && !filas.some((f) => f.tipo !== 'copia'))
    return { error: 'Poné al menos un precio digital: foto suelta, paquete o todas las fotos.' };
  // Coherencia: un paquete no puede salir más caro que comprar las fotos sueltas
  if (foto) {
    const caro = filas.find((f) => f.tipo === 'paquete' && f.precio >= foto * (f.cantidad ?? 0));
    if (caro) return { error: `El paquete de ${caro.cantidad} fotos sale igual o más caro que comprarlas sueltas. Bajale el precio.` };
  }

  // Copias impresas: pedido mínimo y cómo se entregan
  const hayCopias = filas.some((f) => f.tipo === 'copia');
  const minimo = parseInt(String(form.get('copias_minimo') ?? ''), 10);
  const retiro = form.get('copias_retiro') === 'on';
  const lugar = String(form.get('copias_retiro_lugar') ?? '').trim().slice(0, 200);
  const envio = pesos(form.get('copias_envio'));
  if (modo === 'venta' && hayCopias && !retiro && !envio)
    return { error: 'Para vender copias impresas elegí cómo se entregan: retiro gratis, envío a domicilio o las dos.' };

  await sb.from('gv_precios').delete().eq('event_id', eventId);
  if (filas.length) {
    const { error } = await sb.from('gv_precios').insert(filas);
    if (error) return { error: 'No se pudieron guardar los precios. Probá de nuevo.' };
  }
  // En venta, nadie descarga gratis; en solo ver, tampoco
  const lupa = String(form.get('lupa'));
  const patch: Record<string, unknown> = {
    // Con fotos sin marca, el modo venta lo pone /api/evento/[id]/marca al terminar
    modo: convertir ? ev.modo : modo,
    ...(['nitida', 'aumento', 'no'].includes(lupa) && { lupa }),
    copias_minimo: Number.isFinite(minimo) && minimo > 1 ? Math.min(minimo, 500) : null,
    copias_retiro: retiro || !envio,
    copias_retiro_lugar: lugar || null,
    copias_envio: envio,
  };
  if (modo !== 'libre') patch.allow_download = false;
  const { data: act } = await sb.from('gv_events').update(patch).eq('id', eventId).select('allow_download,allow_share,active').single();
  // La galería abierta reemplaza todos los valores con lo que llega: se manda el estado completo
  if (act) await broadcast(eventId, 'evento', { allowDownload: act.allow_download, allowShare: act.allow_share, active: act.active });
  revalidarEvento(eventId);
  return { ok: true, ...(convertir && { convertir }) };
}

/** Estado de las copias impresas de una venta: pendiente → en proceso → entregado. */
export async function estadoCopiasVenta(form: FormData) {
  const id = String(form.get('id') || '');
  const estado = String(form.get('estado') || '');
  if (!['pendiente', 'en_proceso', 'entregado'].includes(estado)) return;
  const sb = db();
  const { data } = await sb.from('gv_ventas').select('event_id').eq('id', id).maybeSingle();
  if (!data) return;
  const { admin } = await requireAccesoEvento(data.event_id as string);
  await sb.from('gv_ventas').update({ estado_copias: estado }).eq('id', id);
  revalidatePath(panelEvento(data.event_id as string, admin));
  revalidatePath('/panel', 'layout');
}

/** Desconecta el Google Drive de la plataforma (las fotos que ya están ahí no se tocan). */
export async function desconectarDriveAccion() {
  await requireAdmin();
  const { desconectarDrive } = await import('@/lib/drive');
  await desconectarDrive();
  revalidatePath('/admin');
}

export type EstadoMover = { movidas: number; quedan: number; error?: string } | null;

/** Mueve a Drive una tanda de las HD que siguen en Supabase. */
export async function moverHDAccion(_: EstadoMover): Promise<EstadoMover> {
  await requireAdmin();
  const { moverHDaDrive } = await import('@/lib/hd');
  try {
    const r = await moverHDaDrive(25);
    revalidatePath('/admin');
    return r;
  } catch (e) {
    return { movidas: 0, quedan: -1, error: (e as Error).message || 'No se pudo mover. Probá de nuevo.' };
  }
}

/**
 * Orden manual de la galería (arrastrar y soltar en el panel): guarda la posición de cada foto
 * y pasa el evento a orden «manual». Las fotos que se suban después quedan al final.
 */
export async function guardarOrden(eventId: string, ids: string[]) {
  await requireAccesoEvento(eventId);
  if (!Array.isArray(ids) || ids.length > 10000 || ids.some((i) => typeof i !== 'string' || !/^[0-9a-f-]{36}$/.test(i)))
    return { error: 'Orden inválido.' };
  const sb = db();
  // De a 25 para no saturar la base con cientos de pedidos juntos
  for (let i = 0; i < ids.length; i += 25) {
    const tanda = ids.slice(i, i + 25);
    const res = await Promise.all(
      tanda.map((id, k) => sb.from('gv_photos').update({ posicion: i + k }).eq('id', id).eq('event_id', eventId))
    );
    if (res.some((r) => r.error)) return { error: 'No se pudo guardar el orden. Probá de nuevo.' };
  }
  await sb.from('gv_events').update({ sort_order: 'manual' }).eq('id', eventId);
  revalidarEvento(eventId);
  return { ok: true };
}

/** Deshace el orden manual: la galería vuelve a ordenarse sola (por hora de captura o más nuevas arriba). */
export async function quitarOrdenManual(eventId: string, modo: 'asc' | 'desc') {
  await requireAccesoEvento(eventId);
  const sb = db();
  await sb.from('gv_photos').update({ posicion: null }).eq('event_id', eventId);
  await sb.from('gv_events').update({ sort_order: modo === 'asc' ? 'asc' : 'desc' }).eq('id', eventId);
  revalidarEvento(eventId);
  return { ok: true };
}
