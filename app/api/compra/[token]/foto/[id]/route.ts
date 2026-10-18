import { descargaHD } from '@/lib/hd';
import { fotosDeVenta, ventaPorToken } from '@/lib/ventas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Una foto comprada, en alta y sin marca. Solo si la compra está pagada y la incluye. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const v = await ventaPorToken(token);
  if (!v || v.estado !== 'aprobado') return new Response('Compra no encontrada', { status: 404 });
  const f = (await fotosDeVenta(v)).find((x) => x.id === id);
  if (!f) return new Response('Esa foto no está en tu compra', { status: 404 });
  return descargaHD(f, f.original_name || f.id);
}
