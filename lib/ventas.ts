import 'server-only';
import { Resend } from 'resend';
import { buscarPagoDeVenta, leerPago, tokenDe } from '@/lib/mp';
import { pesos, type Copia, type Linea } from '@/lib/precios';
import { db } from '@/lib/server';
import { CAMPOS_HD, FILTRO_HD } from '@/lib/hd';

export type Venta = {
  id: string;
  event_id: string;
  fotografo_id: string | null;
  comprador_nombre: string;
  comprador_email: string;
  comprador_whatsapp: string | null;
  items: Linea[];
  todas: boolean;
  fotos: string[];
  copias: Copia[];
  entrega: 'retiro' | 'envio' | null;
  direccion: string | null;
  total: number;
  comision: number;
  estado: 'pendiente' | 'aprobado' | 'rechazado' | 'reintegrado';
  estado_copias: 'pendiente' | 'en_proceso' | 'entregado';
  mp_payment_id: string | null;
  mp_preference_id?: string | null;
  token: string;
  avisado: boolean;
  created_at: string;
  pagado_at: string | null;
};

/** Comisión de la plataforma para un fotógrafo: la suya propia, o la de su plan. Infocus (admin) no paga. */
export async function comisionPct(fotografoId: string) {
  const sb = db();
  const [{ data: f }, { data: adm }, { data: cfg }] = await Promise.all([
    sb.from('fotografos').select('plan,comision_pct').eq('id', fotografoId).maybeSingle(),
    sb.from('admins').select('user_id').eq('user_id', fotografoId).maybeSingle(),
    sb.from('config_plataforma').select('comision_gratis_pct,comision_pro_pct').limit(1).maybeSingle(),
  ]);
  if (adm) return 0;
  if (f?.comision_pct !== null && f?.comision_pct !== undefined) return Number(f.comision_pct);
  const pct = f?.plan === 'pro' ? cfg?.comision_pro_pct : cfg?.comision_gratis_pct;
  return Number(pct ?? (f?.plan === 'pro' ? 2 : 10));
}

export async function ventaPorToken(token: string) {
  if (!/^[0-9a-f]{36}$/.test(token)) return null;
  const { data } = await db().from('gv_ventas').select('*').eq('token', token).maybeSingle();
  return (data as Venta | null) ?? null;
}

const ESTADOS: Record<string, Venta['estado']> = {
  approved: 'aprobado',
  rejected: 'rechazado',
  cancelled: 'rechazado',
  refunded: 'reintegrado',
  charged_back: 'reintegrado',
};

/**
 * Consulta el pago en Mercado Pago (con la cuenta del fotógrafo) y actualiza la venta.
 * Mercado Pago es la única fuente de verdad: ni el aviso ni la vuelta del comprador alcanzan para dar por pagado.
 */
/**
 * ¿El comprador llegó a pagar (o a generar un pago en efectivo)? Si volvió de Mercado Pago sin pagar,
 * la venta queda «pendiente» pero no hay ningún pago: la página tiene que ofrecer pagar de nuevo, no esperar.
 */
export async function hayPagoIniciado(venta: Venta) {
  if (venta.mp_payment_id) return true;
  if (!venta.fotografo_id) return false;
  const token = await tokenDe(venta.fotografo_id);
  if (!token) return false;
  return !!(await buscarPagoDeVenta(token, venta.id).catch(() => null));
}

export async function confirmarVenta(ventaId: string, base: string, paymentId?: string | null) {
  const sb = db();
  const { data } = await sb.from('gv_ventas').select('*').eq('id', ventaId).maybeSingle();
  const venta = data as Venta | null;
  if (!venta?.fotografo_id) return venta;
  const token = await tokenDe(venta.fotografo_id);
  if (!token) return venta;

  const pago = paymentId ? await leerPago(token, paymentId) : await buscarPagoDeVenta(token, venta.id);
  if (!pago || pago.external_reference !== venta.id) return venta;
  const nuevo = ESTADOS[pago.status];
  if (!nuevo || nuevo === venta.estado) return venta;
  // Un pago rechazado no pisa una venta ya aprobada (puede haber varios intentos)
  if (nuevo === 'rechazado' && venta.estado !== 'pendiente') return venta;
  if (nuevo === 'aprobado' && Math.round(pago.transaction_amount) < venta.total) return venta;

  const cambios: Partial<Venta> = { estado: nuevo, mp_payment_id: String(pago.id) };
  if (nuevo === 'aprobado') cambios.pagado_at = new Date().toISOString();
  const { data: act } = await sb.from('gv_ventas').update(cambios).eq('id', venta.id).select('*').single();
  const lista = (act as Venta | null) ?? { ...venta, ...cambios };

  if (lista.estado === 'aprobado') {
    // «avisado» se marca primero y de forma atómica: aunque lleguen dos avisos juntos, sale un solo mail
    const { data: marcar } = await sb.from('gv_ventas').update({ avisado: true }).eq('id', venta.id).eq('avisado', false).select('id');
    if (marcar?.length) await avisarVenta(lista, base);
  }
  return lista;
}

function remitente() {
  return process.env.PRINT_FROM_EMAIL || 'Galería en vivo <galeria@halofineartlab.com>';
}

function tablaItems(items: Linea[]) {
  return items
    .map(
      (l) =>
        `<tr><td style="padding:6px 0;font:15px Arial">${l.cantidad > 1 ? `${l.cantidad} × ` : ''}${l.titulo}</td>` +
        `<td style="padding:6px 0 6px 24px;font:15px Arial;text-align:right">${pesos(l.cantidad * l.unitario)}</td></tr>`
    )
    .join('');
}

/** Mail al comprador con el link de descarga y aviso al fotógrafo. Si algo falla, la venta igual queda en el panel. */
async function avisarVenta(v: Venta, base: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  const sb = db();
  const [{ data: ev }, { data: f }] = await Promise.all([
    sb.from('gv_events').select('name,copias_retiro_lugar').eq('id', v.event_id).maybeSingle(),
    v.fotografo_id ? sb.from('fotografos').select('nombre,email').eq('id', v.fotografo_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const evento = (ev?.name as string) || 'tu evento';
  const estudio = (f?.nombre as string) || 'el fotógrafo';
  const link = `${base}/compra/${v.token}`;
  const hayCopias = v.copias.length > 0;
  const lugar = (ev?.copias_retiro_lugar as string | null) || null;
  // Cómo recibe las copias, en una frase para el comprador y otra para el fotógrafo
  const entregaComprador =
    v.entrega === 'envio'
      ? `Las copias impresas las prepara ${estudio} y te las envía a: ${v.direccion}.`
      : `Las copias impresas las prepara ${estudio}. Retiro: ${lugar || 'te escribe para coordinar dónde retirarlas'}.`;
  const entregaFotografo = v.entrega === 'envio' ? `Envío a domicilio: ${v.direccion}` : `Retiro${lugar ? `: ${lugar}` : ''}`;
  const resend = new Resend(key);

  try {
    await resend.emails.send({
      from: remitente(),
      to: [v.comprador_email],
      subject: `Tus fotos de ${evento}`,
      text:
        `¡Gracias por tu compra, ${v.comprador_nombre}!\n\nDescargá tus fotos acá: ${link}\n` +
        (hayCopias ? `\n${entregaComprador}\n` : '') +
        `\nTotal pagado: ${pesos(v.total)}`,
      html:
        `<div style="font:15px Arial;color:#1c1c1e;max-width:520px">` +
        `<h2 style="font-weight:400;margin:0 0 6px">¡Gracias por tu compra!</h2>` +
        `<p style="margin:0 0 18px;color:#555">${evento} · ${estudio}</p>` +
        `<p><a href="${link}" style="display:inline-block;background:#1c1c1e;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none">Descargar mis fotos</a></p>` +
        `<table style="border-collapse:collapse;margin-top:18px">${tablaItems(v.items)}` +
        `<tr><td style="padding:10px 0 0;font:bold 15px Arial;border-top:1px solid #ddd">Total</td>` +
        `<td style="padding:10px 0 0 24px;font:bold 15px Arial;text-align:right;border-top:1px solid #ddd">${pesos(v.total)}</td></tr></table>` +
        (hayCopias ? `<p style="color:#555">${entregaComprador}</p>` : '') +
        `<p style="color:#888;font-size:13px;margin-top:24px">Guardá este mail: el link sirve para volver a descargarlas.</p></div>`,
    });
  } catch {}

  if (!f?.email) return;
  try {
    await resend.emails.send({
      from: remitente(),
      to: [f.email as string],
      subject: `Nueva venta · ${evento} · ${pesos(v.total)}`,
      text:
        `${v.comprador_nombre} (${v.comprador_email}${v.comprador_whatsapp ? `, ${v.comprador_whatsapp}` : ''}) compró:\n` +
        v.items.map((l) => `${l.cantidad} × ${l.titulo}`).join('\n') +
        `\n\nTotal: ${pesos(v.total)}` +
        (hayCopias ? `\n\nIncluye copias impresas: tenés que prepararlas. ${entregaFotografo}.\nBajalas listas para imprimir (con el encuadre que eligió): ${base}/panel/pedidos` : '') +
        `\n\nPanel: ${base}/panel/eventos/${v.event_id}`,
      html:
        `<div style="font:15px Arial;color:#1c1c1e;max-width:520px"><h2 style="font-weight:400">Nueva venta · ${evento}</h2>` +
        `<p><b>${v.comprador_nombre}</b> · ${v.comprador_email}${v.comprador_whatsapp ? ` · ${v.comprador_whatsapp}` : ''}</p>` +
        `<table style="border-collapse:collapse">${tablaItems(v.items)}</table>` +
        `<p style="font-size:17px"><b>Total: ${pesos(v.total)}</b></p>` +
        (hayCopias ? `<p style="background:#c4f5ce;padding:10px 14px;border-radius:10px">Incluye copias impresas: tenés que prepararlas.<br><b>${entregaFotografo}</b><br><a href="${base}/panel/pedidos">Bajalas listas para imprimir</a></p>` : '') +
        `<p><a href="${base}/panel/eventos/${v.event_id}">Ver en el panel</a></p></div>`,
    });
  } catch {}
}

/** Fotos por archivo ZIP: las compras grandes se bajan en partes para no cortar por tiempo. */
export const FOTOS_POR_ZIP = 60;

/** Fotos que la venta permite descargar (todas las del evento si compró «todas»). */
export async function fotosDeVenta(v: Venta) {
  let q = db().from('gv_photos').select(`id,${CAMPOS_HD},thumb_path,original_name,width,height`).eq('event_id', v.event_id).or(FILTRO_HD);
  if (v.todas) q = q.eq('hidden', false);
  else q = q.in('id', v.fotos.length ? v.fotos : ['00000000-0000-0000-0000-000000000000']);
  const { data } = await q.order('created_at', { ascending: true });
  return (data ?? []) as unknown as {
    id: string;
    hd_path: string | null;
    hd_drive_id: string | null;
    thumb_path: string;
    original_name: string;
    width: number;
    height: number;
  }[];
}
