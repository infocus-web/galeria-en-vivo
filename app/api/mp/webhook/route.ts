import { firmaValida, origen } from '@/lib/mp';
import { confirmarVenta } from '@/lib/ventas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Aviso de Mercado Pago sobre un pago de una venta de fotos.
 * El aviso solo dispara la consulta: confirmarVenta vuelve a leer el pago en Mercado Pago
 * y comprueba que corresponda a esta venta antes de cambiar nada.
 */
async function handle(req: Request) {
  const q = new URL(req.url).searchParams;
  const venta = q.get('venta') || '';
  let type = q.get('type') || q.get('topic') || '';
  let id = q.get('data.id') || q.get('id') || '';
  if (req.method === 'POST') {
    try {
      const body = (await req.json()) as { type?: string; data?: { id?: string | number } };
      type = body.type || type;
      if (body.data?.id) id = String(body.data.id);
    } catch {}
  }
  if (!/^[0-9a-f-]{36}$/.test(venta) || type !== 'payment' || !/^\d+$/.test(id)) return new Response('ok');
  if (firmaValida(req.headers, id) === false) console.warn('webhook venta: firma no coincide, se verifica igual contra Mercado Pago', venta);
  try {
    await confirmarVenta(venta, await origen(), id);
  } catch (e) {
    console.error('webhook venta', venta, e);
    return new Response('error', { status: 500 }); // Mercado Pago reintenta
  }
  return new Response('ok');
}

export const POST = handle;
export const GET = handle;
