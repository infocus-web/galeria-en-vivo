import { NextResponse } from 'next/server';
import { esAdmin } from '@/lib/acceso';
import { driveConfigurado, urlConectarDrive } from '@/lib/drive';
import { crearState, origen } from '@/lib/mp';

export const dynamic = 'force-dynamic';

/** Manda al administrador a autorizar el Google Drive de la plataforma. */
export async function GET() {
  const base = await origen();
  if (!(await esAdmin())) return NextResponse.redirect(`${base}/ingresar`);
  if (!driveConfigurado()) return NextResponse.redirect(`${base}/panel/plataforma/drive?drive=sin-config`);
  return NextResponse.redirect(urlConectarDrive(base, crearState('admin')));
}
