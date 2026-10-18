import 'server-only';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { headers } from 'next/headers';
import { db, siteUrl } from '@/lib/server';

/**
 * Mercado Pago para la venta de fotos.
 * Cada fotógrafo conecta su cuenta (OAuth) y cobra directo; la plataforma se lleva su comisión
 * con marketplace_fee. Las credenciales se guardan cifradas en fotografos_mp (compartida con el marketplace).
 */

const API = 'https://api.mercadopago.com';
const AUTH = 'https://auth.mercadopago.com.ar/authorization';

export const mpConfigurado = () =>
  !!(process.env.MP_CLIENT_ID && process.env.MP_CLIENT_SECRET && process.env.TOKENS_ENCRYPTION_KEY);

/**
 * Dirección desde la que se está usando el sitio (producción o un preview).
 * Así la vuelta de Mercado Pago llega al mismo deploy que inició el pago o la conexión.
 */
export async function origen() {
  const h = await headers();
  const host = h.get('x-forwarded-host') || h.get('host');
  if (!host) return siteUrl();
  const proto = h.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

const redirectUri = (base: string) => `${base}/api/mp/callback`;

function clave() {
  const k = Buffer.from(process.env.TOKENS_ENCRYPTION_KEY || '', 'base64');
  if (k.length !== 32) throw new Error('TOKENS_ENCRYPTION_KEY tiene que ser una clave de 32 bytes en base64');
  return k;
}

/** AES-256-GCM: «iv.tag.datos» en base64. */
export function cifrar(texto: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clave(), iv);
  const datos = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), datos].map((b) => b.toString('base64')).join('.');
}

export function descifrar(guardado: string) {
  const [iv, tag, datos] = guardado.split('.').map((p) => Buffer.from(p, 'base64'));
  const d = createDecipheriv('aes-256-gcm', clave(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(datos), d.final()]).toString('utf8');
}

// ───────── Conexión de la cuenta (OAuth) ─────────

/** «state» firmado: liga la vuelta de Mercado Pago al fotógrafo que inició la conexión. */
function firmar(texto: string) {
  return createHmac('sha256', clave()).update(texto).digest('base64url');
}

/** «state» firmado para una conexión OAuth (Mercado Pago, Google Drive): id + hora + firma. */
export function crearState(id: string) {
  const datos = `${id}.${Date.now()}`;
  return `${datos}.${firmar(datos)}`;
}

export function urlConectar(fotografoId: string, base: string) {
  const state = crearState(fotografoId);
  const u = new URL(AUTH);
  u.searchParams.set('client_id', process.env.MP_CLIENT_ID!);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('platform_id', 'mp');
  u.searchParams.set('state', state);
  u.searchParams.set('redirect_uri', redirectUri(base));
  return u.toString();
}

/** Devuelve el fotógrafo del «state» si la firma es válida y tiene menos de 30 minutos. */
export function leerState(state: string) {
  const [id, ts, firma] = state.split('.');
  if (!id || !ts || !firma) return null;
  const esperada = firmar(`${id}.${ts}`);
  const a = Buffer.from(firma);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Date.now() - Number(ts) > 30 * 60 * 1000) return null;
  return id;
}

type Credenciales = { access_token: string; refresh_token: string; user_id: number; expires_in: number };

async function pedirToken(body: Record<string, string>) {
  const r = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: process.env.MP_CLIENT_ID, client_secret: process.env.MP_CLIENT_SECRET, ...body }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) throw new Error(data.message || `Mercado Pago respondió ${r.status}`);
  return data as Credenciales;
}

async function guardar(fotografoId: string, c: Credenciales) {
  await db()
    .from('fotografos_mp')
    .upsert({
      fotografo_id: fotografoId,
      mp_user_id: String(c.user_id),
      access_token_cifrado: cifrar(c.access_token),
      refresh_token_cifrado: cifrar(c.refresh_token),
      vence_en: new Date(Date.now() + c.expires_in * 1000).toISOString(),
      actualizado_en: new Date().toISOString(),
    });
}

export async function conectarConCodigo(fotografoId: string, code: string, base: string) {
  const c = await pedirToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(base) });
  await guardar(fotografoId, c);
  return c.user_id;
}

/** Credencial vigente del fotógrafo; la renueva sola si vence en menos de 15 días. */
export async function tokenDe(fotografoId: string) {
  const { data } = await db().from('fotografos_mp').select('*').eq('fotografo_id', fotografoId).maybeSingle();
  if (!data?.access_token_cifrado) return null;
  const vence = data.vence_en ? new Date(data.vence_en).getTime() : 0;
  if (vence - Date.now() > 15 * 24 * 3600 * 1000) return descifrar(data.access_token_cifrado);
  try {
    const c = await pedirToken({ grant_type: 'refresh_token', refresh_token: descifrar(data.refresh_token_cifrado) });
    await guardar(fotografoId, c);
    return c.access_token;
  } catch {
    // Si no se pudo renovar pero todavía no venció, se sigue usando
    return vence > Date.now() ? descifrar(data.access_token_cifrado) : null;
  }
}

export async function estadoConexion(fotografoId: string) {
  const { data } = await db().from('fotografos_mp').select('mp_user_id,vence_en,actualizado_en').eq('fotografo_id', fotografoId).maybeSingle();
  return data ? { conectado: true, mpUserId: data.mp_user_id as string, desde: data.actualizado_en as string } : { conectado: false as const };
}

export async function desconectar(fotografoId: string) {
  await db().from('fotografos_mp').delete().eq('fotografo_id', fotografoId);
}

// ───────── Cobro ─────────

export async function crearPreferencia(
  token: string,
  p: {
    ventaId: string;
    titulo: string;
    items: { title: string; quantity: number; unit_price: number }[];
    comision: number;
    email: string;
    nombre: string;
    base: string;
    volver: string;
  }
) {
  const body: Record<string, unknown> = {
    items: p.items.map((i) => ({ ...i, currency_id: 'ARS' })),
    payer: { email: p.email, name: p.nombre },
    external_reference: p.ventaId,
    statement_descriptor: 'FOTOS EN VIVO',
    notification_url: `${p.base}/api/mp/webhook?venta=${p.ventaId}`,
    back_urls: { success: p.volver, pending: p.volver, failure: p.volver },
    auto_return: 'approved',
    binary_mode: false,
    expires: true,
    expiration_date_to: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
  };
  if (p.comision > 0) body.marketplace_fee = p.comision;
  const r = await fetch(`${API}/checkout/preferences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Idempotency-Key': p.ventaId },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.init_point) throw new Error(data.message || `Mercado Pago respondió ${r.status}`);
  return { id: data.id as string, url: data.init_point as string };
}

export type PagoMP = { id: number; status: string; external_reference: string | null; transaction_amount: number };

export async function leerPago(token: string, paymentId: string) {
  const r = await fetch(`${API}/v1/payments/${encodeURIComponent(paymentId)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return (await r.json()) as PagoMP;
}

/** Busca el pago aprobado (o el último) de una venta por su external_reference. */
export async function buscarPagoDeVenta(token: string, ventaId: string) {
  const u = `${API}/v1/payments/search?external_reference=${encodeURIComponent(ventaId)}&sort=date_created&criteria=desc&limit=10`;
  const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const { results } = (await r.json()) as { results?: PagoMP[] };
  return results?.find((x) => x.status === 'approved') ?? results?.[0] ?? null;
}

/**
 * Firma de los avisos de Mercado Pago (x-signature: «ts=…,v1=…»).
 * Igual se vuelve a consultar el pago a Mercado Pago antes de marcar nada: el aviso solo dispara la consulta.
 */
export function firmaValida(headers: Headers, dataId: string) {
  const secreto = process.env.MP_WEBHOOK_SECRET;
  const firma = headers.get('x-signature');
  if (!secreto || !firma) return null; // sin datos para verificar
  const partes = Object.fromEntries(firma.split(',').map((p) => p.trim().split('=') as [string, string]));
  if (!partes.ts || !partes.v1) return false;
  const reqId = headers.get('x-request-id') || '';
  const manifiesto = `id:${dataId.toLowerCase()};request-id:${reqId};ts:${partes.ts};`;
  const esperada = createHmac('sha256', secreto).update(manifiesto).digest('hex');
  const a = Buffer.from(partes.v1);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}
