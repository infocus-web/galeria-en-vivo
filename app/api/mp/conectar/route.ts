import { NextResponse } from 'next/server';
import { fotografoActual } from '@/lib/acceso';
import { mpConfigurado, origen, urlConectar } from '@/lib/mp';

export const dynamic = 'force-dynamic';

/** Manda al fotógrafo a autorizar su cuenta de Mercado Pago. */
export async function GET() {
  const base = await origen();
  const f = await fotografoActual();
  if (!f) return NextResponse.redirect(`${base}/ingresar`);
  if (!mpConfigurado()) return NextResponse.redirect(`${base}/panel/estudio?mp=sin-config`);
  return NextResponse.redirect(urlConectar(f.id, base));
}
