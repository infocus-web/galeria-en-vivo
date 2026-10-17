import { applyMpPayment } from '@/lib/album';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Aviso de Mercado Pago cuando cambia un pago.
 * No confiamos en el contenido del aviso: con el id volvemos a consultar el pago en Mercado Pago
 * y recién ahí extendemos el álbum.
 */
async function handle(req: Request) {
  const q = new URL(req.url).searchParams;
  let type = q.get('type') || q.get('topic') || '';
  let id = q.get('data.id') || q.get('id') || '';
  if (req.method === 'POST') {
    try {
      const body = (await req.json()) as { type?: string; action?: string; data?: { id?: string | number } };
      type = body.type || type;
      if (body.data?.id) id = String(body.data.id);
    } catch {}
  }
  if (type === 'payment' && id) await applyMpPayment(id);
  return new Response('ok');
}

export const POST = handle;
export const GET = handle;
