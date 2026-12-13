'use server';

import { crearPreferencia, origen, tokenDe } from '@/lib/mp';
import { comisionDe, cotizar, digitalesACobrar, totalCopias, type Copia } from '@/lib/precios';
import { db, getEventBySlug, getPrecios } from '@/lib/server';
import { comisionPct } from '@/lib/ventas';
import { FILTRO_HD } from '@/lib/hd';
import { medidasPapel, validarEncuadre } from '@/lib/encuadre';

export type PedidoCompra = {
  slug: string;
  fotos: string[];
  todas: boolean;
  copias: Copia[];
  nombre: string;
  email: string;
  whatsapp: string;
  /** Solo si hay copias impresas */
  entrega?: 'retiro' | 'envio' | null;
  direccion?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Arma la compra: valida todo contra la base, recalcula el precio en el servidor (nunca se usa el del navegador),
 * guarda la venta como pendiente y devuelve el link de pago de Mercado Pago del fotógrafo.
 */
export async function iniciarCompra(p: PedidoCompra): Promise<{ url: string | null; error: string | null }> {
  const nombre = String(p.nombre || '').trim().slice(0, 80);
  const email = String(p.email || '').trim().toLowerCase().slice(0, 120);
  const whatsapp = String(p.whatsapp || '').trim().slice(0, 30);
  if (nombre.length < 2) return { url: null, error: 'Escribí tu nombre.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { url: null, error: 'Revisá el mail: ahí te llegan las fotos.' };

  const ev = await getEventBySlug(String(p.slug || ''));
  if (!ev || !ev.active || ev.modo !== 'venta' || !ev.fotografo_id) return { url: null, error: 'Esta galería no tiene fotos a la venta.' };

  const fotos = [...new Set((p.fotos || []).filter((x) => UUID.test(x)))].slice(0, 2000);
  const copiasIn = (p.copias || []).filter((c) => UUID.test(c.foto)).slice(0, 300);
  const todas = !!p.todas;
  if (!todas && !fotos.length && !copiasIn.length) return { url: null, error: 'El carrito está vacío.' };
  if (copiasIn.length && whatsapp.replace(/\D/g, '').length < 8)
    return { url: null, error: 'Para las copias impresas dejá tu WhatsApp: el fotógrafo te escribe para entregarlas.' };

  // Las fotos tienen que ser de este evento, visibles y con su versión limpia guardada
  const ids = [...new Set([...fotos, ...copiasIn.map((c) => c.foto)])];
  const sb = db();
  const validas = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb
      .from('gv_photos')
      .select('id')
      .eq('event_id', ev.id)
      .eq('hidden', false)
      .or(FILTRO_HD)
      .in('id', ids.slice(i, i + 200));
    data?.forEach((r) => validas.add(r.id as string));
  }
  const fotosOk = fotos.filter((id) => validas.has(id));
  const precios = await getPrecios(ev.id);
  const tamanos = new Set(precios.filter((x) => x.tipo === 'copia').map((x) => x.tamano));
  const copias: Copia[] = copiasIn
    .filter((c) => validas.has(c.foto) && tamanos.has(c.tamano))
    .map((c) => {
      const copia: Copia = { foto: c.foto, tamano: c.tamano, cant: Math.max(1, Math.min(20, Math.round(Number(c.cant)) || 1)) };
      // 13/12/2026: encuadre y blanco y negro elegidos por el invitado (solo en tamaños con medidas entendibles)
      const e = medidasPapel(c.tamano) ? validarEncuadre(c.encuadre) : null;
      if (e && e !== 'invalido') copia.encuadre = e;
      return copia;
    });
  if (fotosOk.length < fotos.length || copias.length < copiasIn.length)
    return { url: null, error: 'Alguna foto del carrito ya no está disponible. Recargá la página y revisalo.' };
  if (copiasIn.some((c) => c.encuadre && validarEncuadre(c.encuadre) === 'invalido'))
    return { url: null, error: 'No se pudo leer el encuadre de una copia. Abrí «Cambiar» en esa copia y tocá «Listo» de nuevo.' };
  if (todas && !precios.some((x) => x.tipo === 'todas')) return { url: null, error: 'Este evento no vende todas las fotos juntas.' };

  // Copias impresas: pedido mínimo y forma de entrega
  let entrega: 'retiro' | 'envio' | null = null;
  let direccion: string | null = null;
  if (copias.length) {
    const n = totalCopias(copias);
    if (ev.copias_minimo && n < ev.copias_minimo)
      return { url: null, error: `El pedido mínimo es de ${ev.copias_minimo} copias impresas: sumá ${ev.copias_minimo - n} más o sacalas del carrito.` };
    const puedeRetiro = ev.copias_retiro !== false || !ev.copias_envio;
    entrega = p.entrega === 'envio' && ev.copias_envio ? 'envio' : p.entrega === 'retiro' && puedeRetiro ? 'retiro' : null;
    if (!entrega) return { url: null, error: 'Elegí cómo recibir las copias impresas.' };
    if (entrega === 'envio') {
      direccion = String(p.direccion || '').trim().slice(0, 300);
      if (direccion.length < 8) return { url: null, error: 'Escribí la dirección de envío completa (calle, número y localidad).' };
    }
  }

  // La digital de una foto pedida impresa va de regalo: no se cobra, pero se entrega
  const fotosEntrega = [...new Set([...fotosOk, ...copias.map((x) => x.foto)])];
  const c = cotizar(precios, digitalesACobrar(fotosOk, copias), copias, todas, entrega === 'envio' ? ev.copias_envio ?? null : null);
  if (c.total <= 0 || !c.lineas.length) return { url: null, error: 'No se pudo calcular el precio. Recargá la página.' };

  const token = await tokenDe(ev.fotografo_id);
  if (!token) return { url: null, error: 'El fotógrafo todavía no habilitó el cobro online. Escribile para comprar.' };
  const comision = comisionDe(c.total, await comisionPct(ev.fotografo_id));

  const { data: venta, error } = await sb
    .from('gv_ventas')
    .insert({
      event_id: ev.id,
      fotografo_id: ev.fotografo_id,
      comprador_nombre: nombre,
      comprador_email: email,
      comprador_whatsapp: whatsapp || null,
      items: c.lineas,
      todas: c.todas,
      fotos: c.todas ? [] : fotosEntrega,
      copias,
      entrega,
      direccion,
      total: c.total,
      comision,
    })
    .select('id,token')
    .single();
  if (error || !venta) return { url: null, error: 'No se pudo iniciar la compra. Probá de nuevo.' };

  const base = await origen();
  try {
    const pref = await crearPreferencia(token, {
      ventaId: venta.id as string,
      titulo: ev.name,
      items: c.lineas.map((l) => ({ title: `${l.titulo} · ${ev.name}`.slice(0, 250), quantity: l.cantidad, unit_price: l.unitario })),
      comision,
      email,
      nombre,
      base,
      volver: `${base}/compra/${venta.token}`,
    });
    await sb.from('gv_ventas').update({ mp_preference_id: pref.id }).eq('id', venta.id);
    return { url: pref.url, error: null };
  } catch (e) {
    console.error('preferencia venta', venta.id, e);
    return { url: null, error: 'Mercado Pago no respondió. Probá de nuevo en un rato.' };
  }
}
