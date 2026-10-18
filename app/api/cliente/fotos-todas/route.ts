import { getClientEvent } from '@/lib/client';
import { albumStatus } from '@/lib/album';
import { db, publicUrl } from '@/lib/server';
import { tieneHD } from '@/lib/hd';

export const dynamic = 'force-dynamic';

/**
 * Lista de todas las fotos del álbum (para que el cliente arme el ZIP en su navegador).
 * En los eventos en venta la galería muestra copias con marca de agua: al cliente que contrató el evento
 * se le dan las limpias (Drive o bucket privado) por /api/cliente/hd/<id>, que verifica su sesión.
 */
export async function GET() {
  const ev = await getClientEvent();
  if (!ev) return new Response('No autorizado', { status: 401 });
  if (albumStatus(ev).estado === 'archivado') return Response.json({ photos: [] });
  const out: { name: string; url: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db()
      .from('gv_photos')
      .select('id,original_name,web_path,hd_path,hd_drive_id')
      .eq('event_id', ev.id)
      .order('original_name')
      .range(from, from + 999);
    out.push(
      ...(data ?? []).map((p) => ({
        name: p.original_name as string,
        url: tieneHD(p) ? `/api/cliente/hd/${p.id}` : publicUrl(p.web_path as string),
      }))
    );
    if (!data || data.length < 1000) break;
  }
  const nat = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  out.sort((a, b) => nat.compare(a.name, b.name));
  return Response.json({ photos: out, name: ev.name }, { headers: { 'Cache-Control': 'no-store' } });
}
