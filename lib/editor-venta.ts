import 'server-only';
import { db } from '@/lib/server';
import { cuentaPorMail } from '@/lib/editor-email';

/**
 * Venta del editor para Lightroom con Mercado Pago (suscripción con prueba gratis).
 * Cobra con la cuenta de la plataforma (MP_ACCESS_TOKEN). La licencia que lee el plugin
 * vive en la tabla `licencias` (estado + vence).
 */

const API = 'https://api.mercadopago.com';
/** Cookie firmada con la cuenta del comprador (7 días). */
export const COOKIE = 'editor_cuenta';
const DIA = 24 * 3600 * 1000;
/** Días de margen después del cobro esperado, por si Mercado Pago reintenta. */
const GRACIA = 3;

export type Plan = { nombre: string; precio: number; diasPrueba: number; volver: string };

const token = () => {
  const t = process.env.MP_ACCESS_TOKEN;
  if (!t) throw new Error('Falta MP_ACCESS_TOKEN');
  return t;
};

async function mp(path: string, init?: RequestInit) {
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}`, ...(init?.headers || {}) },
    cache: 'no-store',
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || `Mercado Pago respondió ${r.status}`);
  return data;
}

/**
 * Plan de suscripción (con la prueba gratis). Se crea una sola vez y se guarda su id;
 * si cambia el precio, los días de prueba o la dirección de vuelta, se crea uno nuevo.
 */
export async function planEditor(p: Plan): Promise<{ id: string; url: string }> {
  const sb = db();
  const motivo =
    p.diasPrueba > 0
      ? `${p.nombre}: ${p.diasPrueba} días gratis, después $ ${p.precio.toLocaleString('es-AR')} por mes`
      : p.nombre;
  const clave = `plan:${p.precio}:${p.diasPrueba}:${p.volver}:${motivo}:tarjeta`;
  const { data } = await sb.from('editor_ajustes').select('valor').eq('clave', clave).maybeSingle();
  if (data?.valor) {
    const guardado = JSON.parse(data.valor) as { id: string; url: string };
    return guardado;
  }
  const plan = await mp('/preapproval_plan', {
    method: 'POST',
    body: JSON.stringify({
      reason: motivo,
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: p.precio,
        currency_id: 'ARS',
        ...(p.diasPrueba > 0 ? { free_trial: { frequency: p.diasPrueba, frequency_type: 'days' } } : {}),
      },
      // Solo tarjeta: si paga con dinero de la cuenta, Mercado Pago cobra al instante y no respeta la prueba gratis.
      payment_methods_allowed: { payment_types: [{ id: 'credit_card' }, { id: 'debit_card' }] },
      back_url: p.volver,
    }),
  });
  const guardado = { id: String(plan.id), url: String(plan.init_point) };
  await sb.from('editor_ajustes').upsert({ clave, valor: JSON.stringify(guardado) });
  return guardado;
}

type Preapproval = {
  id: string;
  status: string;
  preapproval_plan_id?: string;
  date_created: string;
  next_payment_date?: string;
  auto_recurring?: { free_trial?: { frequency: number; frequency_type: string } };
  payer_id?: number | string;
  payer_email?: string;
  card_id?: number | string;
};

export const leerSuscripcion = (id: string) => mp(`/preapproval/${encodeURIComponent(id)}`) as Promise<Preapproval>;

/**
 * Intenta cambiar la fecha del próximo cobro de una suscripción (fecha = AAAA-MM-DD, hora de Argentina).
 * Mercado Pago no documenta bien qué campo lo permite: prueba auto_recurring.start_date y después
 * next_payment_date, y devuelve la fecha que quedó realmente (vuelve a leer la suscripción).
 */
export async function moverProximoCobro(id: string, fecha: string): Promise<{ quedo: string | null; errores: string[] }> {
  const ruta = `/preapproval/${encodeURIComponent(id)}`;
  const iso = `${fecha}T12:00:00.000-03:00`;
  const errores: string[] = [];
  const dia = (x?: string) =>
    x ? new Date(x).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }) : null;
  for (const cuerpo of [{ auto_recurring: { start_date: iso } }, { next_payment_date: iso }]) {
    try {
      await mp(ruta, { method: 'PUT', body: JSON.stringify(cuerpo) });
    } catch (e) {
      errores.push(e instanceof Error ? e.message : String(e));
    }
    const s = await leerSuscripcion(id);
    if (dia(s.next_payment_date) === fecha) return { quedo: s.next_payment_date ?? null, errores };
  }
  const s = await leerSuscripcion(id);
  return { quedo: s.next_payment_date ?? null, errores };
}

/** Cobro de una suscripción → id de la suscripción a la que pertenece. */
export async function suscripcionDeCobro(cobroId: string) {
  const c = (await mp(`/authorized_payments/${encodeURIComponent(cobroId)}`)) as { preapproval_id?: string };
  return c.preapproval_id ?? null;
}

export type Cobro = { id: string; fecha: string; monto: number; estado: string };

/** Cobros de una suscripción en Mercado Pago (los más nuevos primero). */
export async function cobrosDe(preapprovalId: string): Promise<Cobro[]> {
  const r = (await mp(`/authorized_payments/search?preapproval_id=${encodeURIComponent(preapprovalId)}`)) as {
    results?: {
      id: number | string;
      transaction_amount?: number;
      status?: string;
      date_created?: string;
      debit_date?: string;
      payment?: { status?: string };
    }[];
  };
  return (r.results ?? [])
    .map((c) => ({
      id: String(c.id),
      fecha: c.debit_date || c.date_created || '',
      monto: Number(c.transaction_amount ?? 0),
      estado: c.payment?.status || c.status || '',
    }))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
}

/**
 * La prueba gratis se da una sola vez por cuenta de Mercado Pago y por tarjeta.
 * Devuelve true si esa cuenta o tarjeta ya activó una prueba con otra cuenta de After RAW;
 * si no, la anota para esta cuenta.
 */
async function pruebaRepetida(uid: string, s: Preapproval) {
  const claves = [s.payer_id && `mp:cuenta:${s.payer_id}`, s.card_id && `mp:tarjeta:${s.card_id}`].filter(Boolean) as string[];
  if (!claves.length) return false;
  const sb = db();
  const { data } = await sb.from('editor_pruebas_usadas').select('clave,user_id').in('clave', claves);
  if ((data ?? []).some((f) => f.user_id !== uid)) return true;
  await sb.from('editor_pruebas_usadas').upsert(
    claves.map((clave) => ({ clave, user_id: uid })),
    { onConflict: 'clave', ignoreDuplicates: true },
  );
  return false;
}

/**
 * Vuelve a leer la suscripción en Mercado Pago y deja la licencia al día.
 * - authorized dentro de la prueba: «prueba» hasta el fin de la prueba.
 * - authorized después: «activa» hasta el próximo cobro + unos días de margen.
 * - pausada o cancelada: no se toca el vencimiento (lo ya pagado se respeta) y vence sola.
 * userId solo hace falta la primera vez (desde la página de vuelta); después se busca por la suscripción.
 */
export async function sincronizar(preapprovalId: string, userId?: string): Promise<(Preapproval & { pruebaRepetida?: boolean }) | null> {
  let s: Preapproval & { pruebaRepetida?: boolean } = await leerSuscripcion(preapprovalId);
  const sb = db();
  let uid = userId;
  if (!uid) {
    const { data } = await sb.from('editor_suscripciones').select('user_id').eq('mp_preapproval_id', preapprovalId).maybeSingle();
    uid = data?.user_id;
  }
  if (!uid && s.payer_email) {
    // No volvió a la web (pagó desde la app de Mercado Pago u otro navegador): se engancha a la cuenta con el mismo correo
    const u = await cuentaPorMail(s.payer_email.trim().toLowerCase());
    if (u) uid = u.id;
  }
  if (!uid) return null; // todavía no volvió de Mercado Pago: lo engancha la página de vuelta (al entrar con su cuenta)

  // Prueba gratis repetida (misma cuenta de Mercado Pago o misma tarjeta): se cancela esta suscripción
  // antes de dar la licencia; la página de vuelta ofrece suscribirse sin prueba.
  const prueba0 = s.auto_recurring?.free_trial;
  const finPrueba0 = prueba0?.frequency_type === 'days' ? new Date(s.date_created).getTime() + prueba0.frequency * DIA : 0;
  // Mercado Pago a veces no respeta la prueba y cobra en el acto: entonces el próximo cobro queda a un mes, no al fin de la prueba
  const sinCobrar = (fin: number) => !s.next_payment_date || new Date(s.next_payment_date).getTime() <= fin + DIA;
  const enPrueba0 = finPrueba0 > Date.now() && sinCobrar(finPrueba0);
  if (s.status === 'authorized' && enPrueba0 && (await pruebaRepetida(uid, s))) {
    try {
      await mp(`/preapproval/${encodeURIComponent(preapprovalId)}`, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) });
      s = { ...(await leerSuscripcion(preapprovalId)), pruebaRepetida: true };
    } catch (e) {
      console.error('cancelar prueba repetida', e);
      s = { ...s, status: 'cancelled', pruebaRepetida: true };
    }
  }

  await sb.from('editor_suscripciones').upsert({
    mp_preapproval_id: preapprovalId,
    user_id: uid,
    estado: s.status,
    proximo_cobro: s.next_payment_date ?? null,
    actualizado: new Date().toISOString(),
  });

  if (s.status === 'authorized') {
    const prueba = s.auto_recurring?.free_trial;
    const finPrueba = prueba?.frequency_type === 'days' ? new Date(s.date_created).getTime() + prueba.frequency * DIA : 0;
    const enPrueba = finPrueba > Date.now() && sinCobrar(finPrueba);
    const hasta = enPrueba ? finPrueba : (s.next_payment_date ? new Date(s.next_payment_date).getTime() : Date.now()) + GRACIA * DIA;
    const { data: actual } = await sb.from('licencias').select('estado,vence').eq('user_id', uid).maybeSingle();
    // Licencia para siempre (regalo): no se toca
    if (actual && actual.estado === 'activa' && actual.vence === null) return s;
    // Nunca acorta una licencia (por ejemplo una activada a mano)
    const vence = Math.max(hasta, actual?.vence ? new Date(actual.vence).getTime() : 0);
    await sb.from('licencias').upsert({ user_id: uid, estado: enPrueba ? 'prueba' : 'activa', vence: new Date(vence).toISOString() });
  }
  return s;
}

/**
 * Prueba gratis sin tarjeta: crea la licencia «prueba» por unos días solo si la cuenta nunca tuvo licencia.
 * Devuelve true si la creó. (El servidor del programa hace lo mismo al iniciar sesión, y además controla
 * que cada computadora use la prueba una sola vez.)
 */
export async function darPrueba(uid: string, dias: number) {
  const vence = new Date(Date.now() + dias * DIA).toISOString();
  const { data, error } = await db()
    .from('licencias')
    .upsert({ user_id: uid, estado: 'prueba', vence }, { onConflict: 'user_id', ignoreDuplicates: true })
    .select('user_id');
  if (error) console.error('dar prueba', error);
  return !!data?.length;
}

export async function licenciaVigente(userId: string) {
  const { data } = await db().from('licencias').select('estado,vence').eq('user_id', userId).maybeSingle();
  if (!data) return null;
  const ok = !data.vence || new Date(data.vence).getTime() > Date.now();
  return { ...data, ok } as { estado: string; vence: string | null; ok: boolean };
}

/** Anota desde qué conexión (IP) se creó una cuenta: en el admin avisa si salen varias de la misma. No bloquea nada. */
export async function anotarAlta(uid: string, h: Headers, origen: 'web' | 'programa') {
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || '';
  if (!ip) return;
  try {
    await db().from('editor_altas').upsert({ user_id: uid, ip: ip.slice(0, 64), origen }, { onConflict: 'user_id', ignoreDuplicates: true });
  } catch (e) {
    console.error('anotar alta', e);
  }
}
