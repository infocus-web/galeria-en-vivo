'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { adminPorCuenta, esAdmin } from '@/lib/acceso';
import { redirect } from 'next/navigation';
import { supabaseSesion } from '@/lib/supabase/server';
import { db } from '@/lib/server';
import { cancelarSuscripcion, leerSuscripcion } from '@/lib/editor-venta';
import { SITIO, emailAfterRaw, enviarAfterRaw, mandarEmailClave } from '@/lib/editor-email';

export type EstadoRegalo = { error?: string; ok?: string; clave?: string; email?: string; enviado?: boolean } | null;


/** Contraseña fácil de dictar: sin letras que se confunden (l, 1, O, 0). */
function claveNueva() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += letras[randomInt(letras.length)];
  return s;
}

/** Busca la cuenta por correo (las cuentas son pocas: alcanza con recorrer las páginas). */
async function cuentaPorMail(email: string) {
  const sb = db();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const u = data.users.find((x) => x.email?.toLowerCase() === email);
    if (u) return u.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}


const fechaLarga = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });

/** Email de regalo: avisa hasta cuándo, con un enlace para elegir contraseña y los pasos para instalar. */
async function mandarEmailRegalo(email: string, vence: string | null) {
  const { data } = await db().auth.admin.generateLink({ type: 'recovery', email });
  const token = data?.properties?.hashed_token;
  if (!token) throw new Error('sin enlace de recuperación');
  const link = `${SITIO}/clave?t=${encodeURIComponent(token)}`;
  const hasta = vence ? `hasta el ${fechaLarga(vence)}` : 'para siempre';
  const texto = `Te regalaron After RAW ${hasta}, sin pagar nada. Primero elegí tu contraseña con el botón. Después descargá el programa en ${SITIO}/listo, instalalo y, en Lightroom, iniciá sesión con este correo (${email}) y esa contraseña.`;
  await enviarAfterRaw(
    email,
    'Te regalaron After RAW',
    emailAfterRaw({
      kicker: 'Un regalo para vos',
      titulo: `Tenés After RAW ${hasta}`,
      texto,
      boton: 'Elegir mi contraseña',
      link,
      pie: `Si el enlace venció, pedí otro en ${SITIO}/clave con este mismo correo.`,
    }),
    `${texto}\n\nElegí tu contraseña acá: ${link}\nDescargá el programa: ${SITIO}/listo`,
  );
}

/**
 * Regala After RAW: le da licencia a un correo por unos meses o para siempre, sin Mercado Pago.
 * Si la persona no tiene cuenta, se la crea con una contraseña que se muestra una sola vez.
 */
export async function regalar(_: EstadoRegalo, f: FormData): Promise<EstadoRegalo> {
  if (!(await esAdmin())) return { error: 'Solo para administradores.' };
  const email = String(f.get('email') ?? '').trim().toLowerCase().slice(0, 120);
  const meses = String(f.get('meses') ?? '');
  const nota = String(f.get('nota') ?? '').trim().slice(0, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el correo: parece incompleto.' };
  const n = meses === 'siempre' ? null : Number(meses);
  if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 36)) return { error: 'Elegí por cuánto tiempo.' };

  const sb = db();
  let uid: string | null;
  try {
    uid = await cuentaPorMail(email);
  } catch {
    return { error: 'No pude buscar la cuenta. Probá de nuevo.' };
  }
  let clave: string | undefined;
  if (!uid) {
    clave = claveNueva();
    const { data, error } = await sb.auth.admin.createUser({ email, password: clave, email_confirm: true, user_metadata: { nombre: email.split('@')[0], after_raw: true } });
    if (error || !data.user) return { error: 'No pude crear la cuenta. Probá de nuevo.' };
    uid = data.user.id;
  }

  // Suma los meses a lo que ya tenga (si todavía le quedaba licencia), nunca acorta
  const { data: actual } = await sb.from('licencias').select('estado,vence').eq('user_id', uid).maybeSingle();
  let vence: string | null = null;
  if (n !== null) {
    if (actual && actual.estado !== 'vencida' && actual.vence === null) return { error: 'Esa cuenta ya tiene After RAW para siempre.' };
    const desde = actual?.vence && actual.estado !== 'vencida' ? Math.max(Date.now(), new Date(actual.vence).getTime()) : Date.now();
    const d = new Date(desde);
    d.setMonth(d.getMonth() + n);
    vence = d.toISOString();
  }
  const texto = `Regalo${n === null ? ' para siempre' : ` ${n} ${n === 1 ? 'mes' : 'meses'}`}${nota ? `: ${nota}` : ''}`;
  const { error } = await sb.from('licencias').upsert({ user_id: uid, estado: 'activa', vence, nota: texto });
  if (error) return { error: 'No se pudo guardar. Probá de nuevo.' };
  revalidatePath('/', 'layout');
  const hasta = vence ? `hasta el ${fechaLarga(vence)}` : 'para siempre';
  let enviado = true;
  try {
    await mandarEmailRegalo(email, vence);
  } catch (e) {
    console.error('email regalo after raw', e);
    enviado = false;
  }
  return { ok: `Listo: ${email} tiene After RAW ${hasta}.`, clave, email, enviado };
}

/** Vuelve a mandar el email del regalo (con un enlace nuevo para elegir contraseña). Devuelve si salió o no. */
export async function reenviarRegalo(_: EstadoClaveAdmin, f: FormData): Promise<EstadoClaveAdmin> {
  if (!(await esAdmin())) return { error: 'Tenés que entrar como administrador.' };
  const uid = String(f.get('id') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(uid)) return { error: 'No encontré esa cuenta.' };
  const [{ data: u }, { data: lic }] = await Promise.all([
    db().auth.admin.getUserById(uid),
    db().from('licencias').select('vence').eq('user_id', uid).maybeSingle(),
  ]);
  const email = u?.user?.email;
  if (!email || !lic) return { error: 'Esa cuenta no tiene correo o regalo.' };
  try {
    await mandarEmailRegalo(email.toLowerCase(), lic.vence);
    const hora = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });
    return { ok: `Enviado a ${email} (${hora}). Si no lo ve, que revise Spam.` };
  } catch (e) {
    console.error('reenviar regalo after raw', e);
    return { error: 'No se pudo mandar el email. Probá de nuevo en un rato.' };
  }
}

/** Saca un regalo: la licencia vence ahora. */
export async function quitarRegalo(f: FormData) {
  if (!(await esAdmin())) return;
  const uid = String(f.get('id') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(uid)) return;
  await db()
    .from('licencias')
    .update({ estado: 'vencida', vence: new Date().toISOString(), nota: 'Regalo quitado' })
    .eq('user_id', uid);
  revalidatePath('/', 'layout');
}

export type EstadoClaveAdmin = { ok?: string; error?: string } | null;

/** Le manda a un usuario el email para elegir una contraseña nueva (si se la olvidó). Devuelve si salió o no. */
export async function mandarClave(_: EstadoClaveAdmin, f: FormData): Promise<EstadoClaveAdmin> {
  if (!(await esAdmin())) return { error: 'Tenés que entrar como administrador.' };
  const uid = String(f.get('id') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(uid)) return { error: 'No encontré esa cuenta.' };
  const { data: u } = await db().auth.admin.getUserById(uid);
  const email = u?.user?.email;
  if (!email) return { error: 'Esa cuenta no tiene correo.' };
  try {
    await mandarEmailClave(email.toLowerCase());
    const hora = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });
    return { ok: `Enviado a ${email} (${hora}). Puede tardar un par de minutos; si no lo ve, que revise Spam.` };
  } catch (e) {
    console.error('clave desde admin after raw', e);
    return { error: 'No se pudo mandar el email. Probá de nuevo en un rato.' };
  }
}

export type EstadoCobro = { ok?: string; error?: string } | null;

/**
 * Extiende (o fija) hasta cuándo tiene After RAW una cuenta. Mercado Pago no deja mover la fecha de cobro de una
 * suscripción ya activa, así que la fecha se pone en la licencia; con una suscripción activa hay que elegir si
 * Mercado Pago le sigue cobrando como siempre o si se cancela la suscripción (no se puede deshacer: para volver
 * a pagar se suscribe de nuevo desde afterraw.app).
 */
export async function extenderLicencia(_: EstadoCobro, f: FormData): Promise<EstadoCobro> {
  if (!(await esAdmin())) return { error: 'Tenés que entrar como administrador.' };
  const uid = String(f.get('id') ?? '');
  const sub = String(f.get('sub') ?? '');
  const fecha = String(f.get('fecha') ?? '');
  const cobros = String(f.get('cobros') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(uid) || (sub && !/^[\w-]{6,64}$/.test(sub))) return { error: 'No encontré esa cuenta.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'Elegí una fecha.' };
  const vence = new Date(`${fecha}T23:59:59-03:00`);
  if (!(vence.getTime() > Date.now() + 3600e3) || vence.getTime() > Date.now() + 3 * 366 * 864e5)
    return { error: 'La fecha tiene que ser de hoy en adelante (y dentro de 3 años).' };
  if (sub && cobros !== 'seguir' && cobros !== 'cancelar') return { error: 'Elegí qué pasa con los cobros de Mercado Pago.' };

  const sb = db();
  const { data: actual } = await sb.from('licencias').select('estado,vence').eq('user_id', uid).maybeSingle();
  if (actual && actual.estado === 'activa' && actual.vence === null) return { error: 'Esa cuenta ya tiene After RAW para siempre.' };

  let aviso = '';
  if (sub) {
    try {
      const s = await leerSuscripcion(sub);
      if (cobros === 'cancelar' && s.status !== 'cancelled') {
        await cancelarSuscripcion(sub);
        await sb.from('editor_suscripciones').update({ estado: 'cancelled', actualizado: new Date().toISOString() }).eq('mp_preapproval_id', sub);
        aviso = ' Mercado Pago ya no le va a cobrar: si quiere seguir después, se suscribe de nuevo en afterraw.app.';
      } else if (cobros === 'seguir' && s.status === 'authorized' && s.next_payment_date) {
        aviso = ` Mercado Pago le sigue cobrando todos los meses (el próximo, el ${fechaLarga(s.next_payment_date)}).`;
      }
    } catch (e) {
      console.error('extender licencia after raw', sub, e);
      return { error: 'No pude hablar con Mercado Pago, así que no cambié nada. Probá de nuevo en un rato.' };
    }
  }

  const { error } = await sb
    .from('licencias')
    .upsert({ user_id: uid, estado: 'activa', vence: vence.toISOString(), nota: `Regalo: bonificado hasta el ${fechaLarga(vence.toISOString())}` });
  if (error) return { error: 'No se pudo guardar la fecha. Probá de nuevo.' };
  revalidatePath('/', 'layout');
  return { ok: `Listo: tiene After RAW hasta el ${fechaLarga(vence.toISOString())}.${aviso}` };
}

/** Cierra la sesión de After RAW en una computadora de un usuario (cada cuenta se usa en 2 como mucho). */
export async function liberarEquipo(f: FormData) {
  if (!(await esAdmin())) return;
  const uid = String(f.get('id') ?? '');
  const equipo = String(f.get('equipo') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(uid) || !/^[0-9A-Za-z-]{8,64}$/.test(equipo)) return;
  await db().from('editor_equipos').delete().eq('user_id', uid).eq('equipo', equipo);
  revalidatePath('/', 'layout');
}

/** Marca una sugerencia como leída (o la vuelve a no leída). */
export async function marcarSugerencia(f: FormData) {
  if (!(await esAdmin())) return;
  const id = Number(f.get('id'));
  if (!Number.isInteger(id)) return;
  await db().from('editor_sugerencias').update({ leida: f.get('leida') === '1' }).eq('id', id);
  revalidatePath('/', 'layout');
}

export type EstadoEntrar = { error?: string } | null;

/** Ingreso al admin de After RAW (afterraw.app/admin): solo cuentas de administrador. */
export async function entrarAdmin(_: EstadoEntrar, f: FormData): Promise<EstadoEntrar> {
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  const password = String(f.get('password') ?? '');
  if (!email || !password) return { error: 'Completá el correo y la contraseña.' };
  const sb = await supabaseSesion();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return { error: 'El correo o la contraseña no coinciden.' };
  if (!(await adminPorCuenta())) {
    await sb.auth.signOut({ scope: 'local' }); // solo esta sesión: no cierra el programa en Lightroom
    return { error: 'Esa cuenta no es de administrador.' };
  }
  redirect('/admin');
}

export async function salirAdmin() {
  await (await supabaseSesion()).auth.signOut({ scope: 'local' }); // solo esta sesión: no cierra el programa en Lightroom
  redirect('/admin');
}
