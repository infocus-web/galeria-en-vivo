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

export function signClient(eventId: string) {
  const sig = createHmac('sha256', secret()).update(eventId).digest('hex');
  return `${eventId}.${sig}`;
}

function eq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Busca el evento por usuario + clave (el usuario no distingue mayúsculas). */
export async function findClientEvent(user: string, pass: string) {
  const u = user.trim();
  if (!u || !pass) return null;
  const { data } = await db().from('gv_events').select('*').ilike('client_user', u);
  for (const ev of (data ?? []) as (EventRow & { client_pass_hash: string | null })[]) {
    if (ev.client_pass_hash && eq(ev.client_pass_hash, hashClientPass(pass, ev.id))) return ev;
  }
  return null;
}

/** Evento de la sesión del cliente, o null si no hay sesión válida. */
export async function getClientEvent() {
  const raw = (await cookies()).get(CLIENT_COOKIE)?.value || '';
  const [eventId] = raw.split('.');
  if (!eventId || !eq(raw, signClient(eventId))) return null;
  const { data } = await db().from('gv_events').select('*').eq('id', eventId).maybeSingle();
  return (data as EventRow | null) ?? null;
}
