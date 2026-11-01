import 'server-only';
import { db } from '@/lib/server';

/**
 * Precios habituales del fotógrafo (Mi estudio → Precios de venta). Se copian a cada evento nuevo
 * en venta; después, en cada evento, se pueden cambiar sin tocar estos.
 * Se guardan en fotografos.precios_venta (jsonb).
 */
export type PreciosBase = {
  foto: number | null;
  paquetes: { cantidad: number; precio: number }[];
  todas: number | null;
  /** Precio por copia impresa, por tamaño («10x15»: 1500). */
  copias: Record<string, number>;
};

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? '').replace(/\D/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

/** Lee y limpia lo guardado (puede venir de una versión anterior o incompleto). */
export function normalizarBase(v: unknown): PreciosBase | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const paquetes = Array.isArray(o.paquetes)
    ? (o.paquetes as Record<string, unknown>[])
        .map((p) => ({ cantidad: num(p?.cantidad) ?? 0, precio: num(p?.precio) ?? 0 }))
        .filter((p) => p.cantidad >= 2 && p.precio > 0)
    : [];
  const copias: Record<string, number> = {};
  if (o.copias && typeof o.copias === 'object')
    for (const [t, p] of Object.entries(o.copias as Record<string, unknown>)) {
      const n = num(p);
      if (n && /^\d{1,3}x\d{1,3}$/.test(t)) copias[t] = n;
    }
  const base = { foto: num(o.foto), paquetes, todas: num(o.todas), copias };
  return base.foto || base.todas || base.paquetes.length ? base : null;
}

export async function preciosBaseDe(fotografoId: string | null | undefined) {
  if (!fotografoId) return null;
  const { data } = await db().from('fotografos').select('precios_venta').eq('id', fotografoId).maybeSingle();
  return normalizarBase(data?.precios_venta);
}

/** Filas de gv_precios para un evento a partir de los precios habituales. */
export function filasDesdeBase(eventId: string, base: PreciosBase, tamanos: string[]) {
  const filas: { event_id: string; tipo: string; cantidad: number | null; tamano: string | null; precio: number }[] = [];
  if (base.foto) filas.push({ event_id: eventId, tipo: 'foto', cantidad: null, tamano: null, precio: base.foto });
  for (const p of base.paquetes) filas.push({ event_id: eventId, tipo: 'paquete', cantidad: p.cantidad, tamano: null, precio: p.precio });
  if (base.todas) filas.push({ event_id: eventId, tipo: 'todas', cantidad: null, tamano: null, precio: base.todas });
  for (const t of tamanos) if (base.copias[t]) filas.push({ event_id: eventId, tipo: 'copia', cantidad: null, tamano: t, precio: base.copias[t] });
  return filas;
}
