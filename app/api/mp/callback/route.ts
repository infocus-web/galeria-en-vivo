import { NextResponse } from 'next/server';
import { fotografoActual } from '@/lib/acceso';
import { conectarConCodigo, leerState, origen } from '@/lib/mp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Vuelta de Mercado Pago después de que el fotógrafo autoriza su cuenta. */
export async function GET(req: Request) {
  const base = await origen();
  const q = new URL(req.url).searchParams;
  const volver = (estado: string) => NextResponse.redirect(`${base}/panel/estudio?mp=${estado}`);
  const code = q.get('code');
  const id = leerState(q.get('state') || '');
  if (!code || !id) return volver('error');
  // El que vuelve tiene que ser el mismo fotógrafo que inició la conexión
  const f = await fotografoActual();
  if (!f || f.id !== id) return volver('error');
  try {
    await conectarConCodigo(f.id, code, base);
  } catch {
    return volver('error');
  }
  return volver('ok');
}
