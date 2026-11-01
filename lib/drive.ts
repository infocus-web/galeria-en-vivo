import 'server-only';
import { cifrar, descifrar } from '@/lib/mp';
import { db } from '@/lib/server';

/**
 * Google Drive de la plataforma: ahí se guardan las fotos HD (limpias) de los eventos en venta.
 * Se conecta una sola vez desde /admin con OAuth. El permiso es «drive.file»: la app solo ve y toca
 * los archivos que ella misma creó, nunca el resto del Drive.
 * Estructura: «Fotos en vivo» / «<evento> (<slug>)» / <id>.jpg
 */

const CLAVE = 'google_drive';
const RAIZ = 'Fotos en vivo';
const API = 'https://www.googleapis.com/drive/v3';
const SUBIR = 'https://www.googleapis.com/upload/drive/v3/files';
const CARPETA = 'application/vnd.google-apps.folder';

export const driveConfigurado = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.TOKENS_ENCRYPTION_KEY);

const redirectUri = (base: string) => `${base}/api/drive/callback`;

export function urlConectarDrive(base: string, state: string) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!);
  u.searchParams.set('redirect_uri', redirectUri(base));
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'https://www.googleapis.com/auth/drive.file openid email');
  u.searchParams.set('access_type', 'offline');
  u.searchParams.set('prompt', 'consent'); // siempre devuelve el refresh_token
  u.searchParams.set('state', state);
  return u.toString();
}

async function pedirToken(body: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) throw new Error(data.error_description || data.error || `Google respondió ${r.status}`);
  return data as { access_token: string; refresh_token?: string; expires_in: number };
}

/** Vuelta de Google: guarda la credencial (cifrada) y la cuenta conectada. */
export async function conectarDrive(code: string, base: string) {
  const t = await pedirToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(base) });
  if (!t.refresh_token) throw new Error('Google no devolvió acceso permanente. Probá conectar de nuevo.');
  const yo = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${t.access_token}` } })
    .then((r) => r.json())
    .catch(() => ({}));
  await db()
    .from('gv_integraciones')
    .upsert({ clave: CLAVE, cuenta: (yo.email as string) || null, token_cifrado: cifrar(t.refresh_token), datos: {}, actualizado_en: new Date().toISOString() });
  cache = null;
}

export async function estadoDrive() {
  const { data } = await db().from('gv_integraciones').select('cuenta,actualizado_en').eq('clave', CLAVE).maybeSingle();
  return data ? { conectado: true as const, cuenta: (data.cuenta as string) || 'Google Drive', desde: data.actualizado_en as string } : { conectado: false as const };
}

export async function desconectarDrive() {
  await db().from('gv_integraciones').delete().eq('clave', CLAVE);
  cache = null;
}

// Credencial de acceso (dura 1 hora): se guarda en memoria mientras la función siga viva
let cache: { token: string; vence: number } | null = null;

async function token() {
  if (cache && cache.vence > Date.now() + 60_000) return cache.token;
  const { data } = await db().from('gv_integraciones').select('token_cifrado').eq('clave', CLAVE).maybeSingle();
  if (!data) return null;
  const t = await pedirToken({ grant_type: 'refresh_token', refresh_token: descifrar(data.token_cifrado as string) });
  cache = { token: t.access_token, vence: Date.now() + t.expires_in * 1000 };
  return t.access_token;
}

/** ¿Hay Drive para guardar? (configurado y conectado) */
export async function driveListo() {
  if (!driveConfigurado()) return false;
  try {
    return !!(await token());
  } catch {
    return false;
  }
}

async function api(path: string, init: RequestInit = {}) {
  const t = await token();
  if (!t) throw new Error('Google Drive no está conectado');
  return fetch(path.startsWith('http') ? path : `${API}${path}`, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${t}` } });
}

async function crearCarpeta(nombre: string, padre?: string) {
  const r = await api('/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nombre, mimeType: CARPETA, ...(padre ? { parents: [padre] } : {}) }),
  });
  const d = await r.json();
  if (!r.ok || !d.id) throw new Error(d.error?.message || 'No se pudo crear la carpeta en Drive');
  return d.id as string;
}

/** Carpeta «Fotos en vivo» en la raíz del Drive (se crea la primera vez). */
async function carpetaRaiz() {
  const { data } = await db().from('gv_integraciones').select('datos').eq('clave', CLAVE).maybeSingle();
  const datos = (data?.datos as { raiz?: string }) || {};
  if (datos.raiz) return datos.raiz;
  const id = await crearCarpeta(RAIZ);
  await db().from('gv_integraciones').update({ datos: { ...datos, raiz: id } }).eq('clave', CLAVE);
  return id;
}

/** Carpeta del evento. Si dos subidas llegan juntas y crean dos, queda la primera y la otra va a la papelera. */
async function carpetaEvento(ev: { id: string; name: string; slug: string }) {
  const sb = db();
  const { data } = await sb.from('gv_events').select('drive_carpeta_id').eq('id', ev.id).maybeSingle();
  if (data?.drive_carpeta_id) return data.drive_carpeta_id as string;
  const nueva = await crearCarpeta(`${ev.name} (${ev.slug})`.replace(/[\\/]/g, '-').slice(0, 200), await carpetaRaiz());
  const { data: puesta } = await sb.from('gv_events').update({ drive_carpeta_id: nueva }).eq('id', ev.id).is('drive_carpeta_id', null).select('id');
  if (puesta?.length) return nueva;
  await papelera(nueva).catch(() => {});
  const { data: otra } = await sb.from('gv_events').select('drive_carpeta_id').eq('id', ev.id).single();
  return otra!.drive_carpeta_id as string;
}

/** Sube una foto a la carpeta del evento y devuelve el id del archivo en Drive. */
export async function subirADrive(ev: { id: string; name: string; slug: string }, nombre: string, datos: Buffer | Uint8Array, tipo = 'image/jpeg') {
  const carpeta = await carpetaEvento(ev);
  const limite = `fev${Date.now().toString(36)}`;
  const meta = JSON.stringify({ name: nombre, parents: [carpeta] });
  const cuerpo = Buffer.concat([
    Buffer.from(`--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${limite}\r\nContent-Type: ${tipo}\r\n\r\n`),
    Buffer.from(datos),
    Buffer.from(`\r\n--${limite}--`),
  ]);
  const r = await api(`${SUBIR}?uploadType=multipart&fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    body: cuerpo,
  });
  const d = await r.json();
  if (!r.ok || !d.id) throw new Error(d.error?.message || 'No se pudo subir la foto a Drive');
  return d.id as string;
}

/** Descarga un archivo de Drive (la respuesta trae el contenido en stream). */
export async function bajarDeDrive(id: string) {
  const r = await api(`/files/${encodeURIComponent(id)}?alt=media`);
  return r.ok ? r : null;
}

/** Manda un archivo a la papelera de Drive (se puede recuperar desde ahí durante 30 días). */
export async function papelera(id: string) {
  await api(`/files/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trashed: true }),
  });
}

/**
 * Sesión de subida directa a Drive (los originales exportados, ~3 MB): el servidor la abre con su permiso
 * y le pasa la dirección a la notebook, que manda el archivo directo a Google sin pasar por Vercel
 * (que corta los cuerpos de más de 4,5 MB). La dirección sirve solo para ese archivo y vence en una semana.
 * El archivo lo crea la app, así que queda dentro del permiso «drive.file».
 */
export async function abrirSubidaDirecta(
  ev: { id: string; name: string; slug: string },
  nombre: string,
  tamano: number,
  tipo = 'image/jpeg'
) {
  const carpeta = await carpetaEvento(ev);
  const r = await api(`${SUBIR}?uploadType=resumable&fields=id,size`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': tipo,
      'X-Upload-Content-Length': String(tamano),
    },
    body: JSON.stringify({ name: nombre, parents: [carpeta] }),
  });
  const url = r.headers.get('location');
  if (!r.ok || !url) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.error?.message || 'Drive no abrió la subida');
  }
  return { url, carpeta };
}

/** Datos de un archivo de Drive (para confirmar que una subida directa terminó bien). */
export async function datosArchivoDrive(id: string) {
  const r = await api(`/files/${encodeURIComponent(id)}?fields=id,name,size,parents,trashed`);
  if (!r.ok) return null;
  return (await r.json()) as { id: string; name: string; size?: string; parents?: string[]; trashed?: boolean };
}
