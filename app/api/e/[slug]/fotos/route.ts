import { NextResponse } from 'next/server';
import { getEventBySlug, getPhotos, toClient } from '@/lib/server';
import { albumStatus } from '@/lib/album';

export const dynamic = 'force-dynamic';

// Chequeo de respaldo: el celular del invitado pregunta "¿hay fotos nuevas desde X?"
// por si se cortó la conexión en tiempo real (pantalla bloqueada, mala señal, etc.).
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const after = new URL(req.url).searchParams.get('after') || undefined;

  const ev = await getEventBySlug(slug);
  if (!ev || !ev.active || ['vencido', 'archivado'].includes(albumStatus(ev).estado)) return NextResponse.json({ error: 'no disponible' }, { status: 404 });

  const [nuevas, recientes] = await Promise.all([
    getPhotos(ev.id, { after, limit: 200 }),
    // ids de las últimas 300 para detectar borradas
    getPhotos(ev.id, { limit: 300 }),
  ]);

  return NextResponse.json(
    {
      photos: nuevas.map(toClient),
      recentIds: recientes.map((p) => p.id),
      settings: { allowDownload: ev.allow_download, allowShare: ev.allow_share },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
