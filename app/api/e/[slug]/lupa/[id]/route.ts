import { albumStatus } from '@/lib/album';
import { CAMPOS_HD, tieneHD } from '@/lib/hd';
import { calcularRegion, fuenteLupa, leerPedido, recorte } from '@/lib/lupaServidor';
import { db, getEventBySlug } from '@/lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Pedacito nítido (sin marca de agua) de una foto en venta, para la lupa del visor.
 * Solo si el evento está en venta con la lupa nítida elegida, está online y la foto está visible.
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const pedido = leerPedido(new URL(req.url).searchParams);
  if (!pedido || !/^[0-9a-f-]{36}$/.test(id)) return new Response('Pedido inválido', { status: 400 });

  const ev = await getEventBySlug(slug);
  const disponible =
    ev && ev.active && ev.modo === 'venta' && (ev.lupa ?? 'nitida') === 'nitida' && !['vencido', 'archivado'].includes(albumStatus(ev).estado);
  if (!disponible) return new Response('No disponible', { status: 404 });

  const { data } = await db()
    .from('gv_photos')
    .select(`id,web_path,hidden,${CAMPOS_HD}`)
    .eq('id', id)
    .eq('event_id', ev.id)
    .maybeSingle();
  const foto = data as { id: string; web_path: string; hidden: boolean; hd_path: string | null; hd_drive_id: string | null } | null;
  if (!foto || foto.hidden || !tieneHD(foto)) return new Response('No disponible', { status: 404 });

  try {
    const fuente = await fuenteLupa(foto);
    return await recorte(fuente, calcularRegion(fuente, pedido));
  } catch (e) {
    console.error('lupa', id, e);
    return new Response('No se pudo armar la lupa', { status: 502 });
  }
}
