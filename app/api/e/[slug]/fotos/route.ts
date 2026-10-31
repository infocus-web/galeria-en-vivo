import { NextResponse } from 'next/server';
import { PHOTO_FIELDS, db, getEventBySlug, getPhotos, toClient, type PhotoRow } from '@/lib/server';
import { albumStatus } from '@/lib/album';

export const dynamic = 'force-dynamic';

// Chequeo de respaldo: el celular del invitado pregunta "¿hay fotos nuevas desde X?"
// por si se cortó la conexión en tiempo real (pantalla bloqueada, mala señal, etc.).
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const q = new URL(req.url).searchParams;
  const after = q.get('after') || undefined;

  const ev = await getEventBySlug(slug);
  if (!ev || !ev.active || ['vencido', 'archivado'].includes(albumStatus(ev).estado)) return NextResponse.json({ error: 'no disponible' }, { status: 404 });

  // Versión actual de unas fotos puntuales (se reemplazaron por su versión retocada)
  const ids = (q.get('ids') || '')
    .split(',')
    .filter((x) => /^[0-9a-f-]{36}$/i.test(x))
    .slice(0, 50);
  if (ids.length) {
    const { data } = await db().from('gv_photos').select(PHOTO_FIELDS).eq('event_id', ev.id).eq('hidden', false).in('id', ids);
    return NextResponse.json({ photos: (data ?? []).map((p) => toClient(p as PhotoRow)) }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const [nuevas, recientes] = await Promise.all([
    getPhotos(ev.id, { after, limit: 200 }),
    // ids de las últimas 300 para detectar borradas
    getPhotos(ev.id, { limit: 300 }),
  ]);

  return NextResponse.json(
    {
      photos: nuevas.map(toClient),
      recentIds: recientes.map((p) => p.id),
      // Archivo de cada una: si cambia, la foto se reemplazó y el celular la vuelve a pedir
      recentWeb: recientes.map((p) => p.web_path.split('/').pop() || ''),
      settings: { allowDownload: ev.allow_download, allowShare: ev.allow_share },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
