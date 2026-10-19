import { NextResponse } from 'next/server';
import { esAdmin } from '@/lib/acceso';
import { conectarDrive } from '@/lib/drive';
import { leerState, origen } from '@/lib/mp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Vuelta de Google después de autorizar el Drive. */
export async function GET(req: Request) {
  const base = await origen();
  const q = new URL(req.url).searchParams;
  const volver = (estado: string) => NextResponse.redirect(`${base}/panel/plataforma/drive?drive=${estado}`);
  const code = q.get('code');
  if (!code || leerState(q.get('state') || '') !== 'admin' || !(await esAdmin())) return volver('error');
  try {
    await conectarDrive(code, base);
  } catch (e) {
    console.error('drive callback', e);
    return volver('error');
  }
  return volver('ok');
}
