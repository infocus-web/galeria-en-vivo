import 'server-only';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { db } from '@/lib/server';
import { FOTOGRAFO_FIELDS, type Fotografo } from '@/lib/acceso';

/**
 * Programa de subida de los fotógrafos (uploader/fotosenvivo.mjs).
 * Se vincula una vez con un código que el fotógrafo aprueba en /panel/vincular y desde ahí
 * se autentica con un token personal. En la base solo queda el hash del token.
 */
export const PREFIJO_TOKEN = 'fev_';

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

export const nuevoToken = () => PREFIJO_TOKEN + randomBytes(32).toString('base64url');
export const nuevoSecreto = () => randomBytes(32).toString('base64url');

// Sin letras que se confunden (0/O, 1/I/L): el fotógrafo puede tener que tipearlo
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function nuevoCodigo() {
  const c = Array.from({ length: 8 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

/** "abcd 2345", "ABCD2345" y "abcd-2345" valen igual. */
export function normalizarCodigo(c: string) {
  const s = c.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : null;
}

export const bearer = (req: Request) => (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();

/** Fotógrafo aprobado dueño del token del programa, o null. */
export async function fotografoDelToken(req: Request): Promise<Fotografo | null> {
  const t = bearer(req);
  if (!t.startsWith(PREFIJO_TOKEN)) return null;
  const sb = db();
  const { data: tok } = await sb
    .from('gv_upload_tokens')
    .select('id,fotografo_id,ultimo_uso')
    .eq('token_hash', hashToken(t))
    .is('revocado_en', null)
    .maybeSingle();
  if (!tok) return null;
  const { data: f } = await sb.from('fotografos').select(FOTOGRAFO_FIELDS).eq('id', tok.fotografo_id).maybeSingle();
  if (!f || f.estado !== 'aprobado') return null;
  // "Último uso" en el panel: alcanza con actualizarlo cada tanto, no en cada foto
  if (!tok.ultimo_uso || Date.now() - new Date(tok.ultimo_uso).getTime() > 5 * 60_000) {
    await sb.from('gv_upload_tokens').update({ ultimo_uso: new Date().toISOString() }).eq('id', tok.id);
  }
  return f as Fotografo;
}

/** Instalador del programa, en el bucket público de la galería. */
export const PROGRAMA_PATH = 'programa/FotosEnVivo-Setup.exe';
