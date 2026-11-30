import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db, type EventRow } from '@/lib/server';

/** Acceso del cliente que contrató el evento (ocultar / borrar fotos de su galería). */
export const CLIENT_COOKIE = 'gv_cliente';

export function hashClientPass(pass: string, eventId: string) {
  return createHash('sha256').update(`${pass}:${eventId}`).digest('hex');
}

function secret() {
  return `${process.env.ADMIN_PASSWORD || ''}:${process.env.SUPABASE_SERVICE_ROLE_KEY || ''}:cliente`;
}

/**
 * Sesión del cliente: el evento que está mirando y todos los eventos que puede ver
 * (los que tienen el mismo usuario y clave). Formato: «activo.id1~id2.firma».
 */
export function signClient(eventId: string, ids: string[] = [eventId]) {
  const lista = Array.from(new Set([eventId, ...ids])).join('~');
  const sig = createHmac('sha256', secret()).update(`${eventId}|${lista}`).digest('hex');
  return `${eventId}.${lista}.${sig}`;
}

/** Firma vieja (un solo evento): sigue valiendo para las sesiones ya abiertas */
function signViejo(eventId: string) {
  return `${eventId}.${createHmac('sha256', secret()).update(eventId).digest('hex')}`;
}

/** Lee la cookie: evento activo + lista de eventos del cliente, o null si no es válida. */
export async function leerSesionCliente() {
  const raw = (await cookies()).get(CLIENT_COOKIE)?.value || '';
  const partes = raw.split('.');
  if (partes.length === 2) {
    const [id] = partes;
    return id && eq(raw, signViejo(id)) ? { activo: id, ids: [id] } : null;
  }
  if (partes.length !== 3) return null;
  const [activo, lista] = partes;
  const ids = lista.split('~').filter(Boolean);
  if (!activo || !ids.includes(activo) || !eq(raw, signClient(activo, ids))) return null;
  return { activo, ids };
}

function eq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Todos los eventos de un cliente: los que tienen ese usuario y esa clave
 * (el usuario no distingue mayúsculas). Solo se juntan eventos del mismo fotógrafo,
 * así dos clientes de fotógrafos distintos con el mismo usuario nunca se mezclan.
 * Ordenados del más nuevo al más viejo.
 */
export async function findClientEvents(user: string, pass: string) {
  const u = user.trim();
  if (!u || !pass) return [];
  const { data } = await db()
    .from('gv_events')
    .select('*')
    .ilike('client_user', u)
    .order('created_at', { ascending: false });
  const ok = ((data ?? []) as (EventRow & { client_pass_hash: string | null })[]).filter(
    (ev) => ev.client_pass_hash && eq(ev.client_pass_hash, hashClientPass(pass, ev.id))
  );
  if (!ok.length) return [];
  const dueno = ok[0].fotografo_id ?? null;
  return ok.filter((ev) => (ev.fotografo_id ?? null) === dueno);
}

/** Busca un evento por usuario + clave (el más nuevo si hay varios). */
export async function findClientEvent(user: string, pass: string) {
  return (await findClientEvents(user, pass))[0] ?? null;
}

/** Evento que el cliente está mirando, o null si no hay sesión válida. */
export async function getClientEvent() {
  const ses = await leerSesionCliente();
  if (!ses) return null;
  const { data } = await db().from('gv_events').select('*').eq('id', ses.activo).maybeSingle();
  return (data as EventRow | null) ?? null;
}

/** Todos los eventos del cliente (para la pantalla «Tus eventos»), del más nuevo al más viejo. */
export async function getClientEvents() {
  const ses = await leerSesionCliente();
  if (!ses) return null;
  const { data } = await db().from('gv_events').select('*').in('id', ses.ids).order('created_at', { ascending: false });
  return { activo: ses.activo, eventos: (data ?? []) as EventRow[] };
}
