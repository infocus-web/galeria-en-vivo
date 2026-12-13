import 'server-only';
import { db } from '@/lib/server';

/** Largo de la huella de una cara (modelo faceres de Human). */
export const LARGO_HUELLA = 1024;
/**
 * Parecido mínimo para mostrar una foto (escala de Human, 0 a 1; desde 0.5 la librería lo considera la misma persona).
 * Si aparecen fotos de otras personas, subirlo (0.6); si faltan fotos de la persona, bajarlo (0.5).
 */
export const PARECIDO_MINIMO = 0.55;

/** Valida una huella que llega del navegador y la pasa al formato de pgvector. */
export function huellaSQL(h: unknown): string | null {
  if (!Array.isArray(h) || h.length !== LARGO_HUELLA) return null;
  if (!h.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1000)) return null;
  return `[${h.map((x: number) => Math.round(x * 1e5) / 1e5).join(',')}]`;
}

/** ¿El evento tiene alguna cara analizada? (para mostrar el botón de la selfie) */
export async function tieneCaras(eventId: string) {
  const { count } = await db().from('gv_caras').select('id', { count: 'exact', head: true }).eq('event_id', eventId).limit(1);
  return (count ?? 0) > 0;
}
