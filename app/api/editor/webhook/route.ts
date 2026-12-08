import { firmaValida } from '@/lib/mp';
import { sincronizar, suscripcionDeCobro } from '@/lib/editor-venta';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Avisos de Mercado Pago de las suscripciones del editor («Planes y suscripciones» en el panel de Mercado Pago).
 * El aviso solo dispara la consulta: sincronizar vuelve a leer la suscripción antes de tocar la licencia.
 */
async function handle(req: Request) {
  const q = new URL(req.url).searchParams;
  let type = q.get('type') || q.get('topic') || '';
  let id = q.get('data.id') || q.get('id') || '';
  if (req.method === 'POST') {
    try {
      const body = (await req.json()) as { type?: string; data?: { id?: string | number } };
      type = body.type || type;
      if (body.data?.id) id = String(body.data.id);
    } catch {}
  }
  if (!/^[\w-]{1,64}$/.test(id)) return new Response('ok');
  if (firmaValida(req.headers, id) === false) console.warn('webhook editor: firma no coincide, se verifica igual contra Mercado Pago', id);
  try {
    if (type === 'subscription_preapproval' || type === 'preapproval') await sincronizar(id);
    else if (type === 'subscription_authorized_payment') {
      const pre = await suscripcionDeCobro(id);
      if (pre) await sincronizar(pre);
    }
  } catch (e) {
    console.error('webhook editor', type, id, e);
    return new Response('error', { status: 500 }); // Mercado Pago reintenta
  }
  return new Response('ok');
}

export const POST = handle;
export const GET = handle;
