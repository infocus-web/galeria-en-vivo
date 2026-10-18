import { getClientEvent } from '@/lib/client';
import { albumStatus } from '@/lib/album';
import { BUCKET_VENTAS, db, publicUrl } from '@/lib/server';

export const dynamic = 'force-dynamic';

/**
 * Lista de todas las fotos del álbum (para que el cliente arme el ZIP en su navegador).
 * En los eventos en venta la galería muestra copias con marca de agua: al cliente que contrató el evento
 * se le dan las limpias del bucket privado, con links firmados que vencen en 2 horas.
 */
export async function GET() {
  const ev = await getClientEvent();
  if (!ev) return new Response('No autorizado', { status: 401 });
  if (albumStatus(ev).estado === 'archivado') return Response.json({ photos: [] });
  const out: { name: string; url: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db()
      .from('gv_photos')
      .select('original_name,web_path,hd_path')
      .eq('event_id', ev.id)
      .order('original_name')
      .range(from, from + 999);
    const filas = data ?? [];
    const conHd = filas.filter((p) => p.hd_path);
    const firmadas = new Map<string, string>();
    for (let i = 0; i < conHd.length; i += 500) {
      const parte = conHd.slice(i, i + 500).map((p) => p.hd_path as string);
      const { data: urls } = await db().storage.from(BUCKET_VENTAS).createSignedUrls(parte, 60 * 60 * 2);
      urls?.forEach((u, k) => u.signedUrl && firmadas.set(parte[k], u.signedUrl));
    }
    out.push(
      ...filas.map((p) => ({
        name: p.original_name as string,
        url: (p.hd_path && firmadas.get(p.hd_path as string)) || publicUrl(p.web_path as string),
      }))
    );
    if (!data || data.length < 1000) break;
  }
  const nat = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  out.sort((a, b) => nat.compare(a.name, b.name));
  return Response.json({ photos: out, name: ev.name }, { headers: { 'Cache-Control': 'no-store' } });
}
