import { NextResponse } from 'next/server';
import { db, getEventBySlug } from '@/lib/server';
import { albumStatus } from '@/lib/album';
import { PARECIDO_MINIMO, huellaSQL } from '@/lib/caras';

export const dynamic = 'force-dynamic';

/**
 * Búsqueda por selfie: el celular del invitado manda solo la huella numérica de su cara
 * (la foto de la selfie nunca sale del teléfono) y recibe las fotos donde aparece.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ev = await getEventBySlug(slug);
  if (!ev || !ev.active || ['vencido', 'archivado'].includes(albumStatus(ev).estado)) {
    return NextResponse.json({ error: 'no disponible' }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as { huella?: unknown } | null;
  const huella = huellaSQL(body?.huella);
  if (!huella) return NextResponse.json({ error: 'Selfie inválida' }, { status: 400 });

  const { data, error } = await db().rpc('buscar_caras', { p_event: ev.id, p_huella: huella, p_min: PARECIDO_MINIMO, p_limite: 300 });
  if (error) return NextResponse.json({ error: 'No se pudo buscar' }, { status: 500 });
  const ids = ((data ?? []) as { photo_id: string }[]).map((r) => r.photo_id);
  return NextResponse.json({ ids }, { headers: { 'Cache-Control': 'no-store' } });
}
