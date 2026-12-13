/**
 * Cálculo del precio de un carrito. Puro (sin base de datos): lo usan el carrito en el navegador,
 * para mostrar el total al instante, y el servidor, que siempre recalcula antes de cobrar.
 */

import type { Encuadre } from './encuadre';

export type PrecioLista = { tipo: 'foto' | 'paquete' | 'todas' | 'copia'; cantidad: number | null; tamano: string | null; precio: number };

/** `encuadre`: 13/12/2026, parte de la foto a imprimir y blanco y negro (sin él, se imprime como siempre). */
export type Copia = { foto: string; tamano: string; cant: number; encuadre?: Encuadre };

export type Linea = { titulo: string; cantidad: number; unitario: number };

export type Cotizacion = {
  lineas: Linea[];
  total: number;
  /** El carrito se cobra como «todas las fotos» (más barato o elegido). */
  todas: boolean;
  /** Lo que cuestan solo las fotos digitales elegidas. */
  digital: number;
  /** Si conviene pasarse a «todas»: cuánto más cuesta. */
  sugerirTodas: number | null;
  /** Lo que se ahorra frente a pagarlas sueltas. */
  ahorro: number;
};

/** Combinación más barata de fotos sueltas y paquetes para llevarse n fotos (se puede «sobrar» lugar en un paquete). */
export function mejorDigital(n: number, lista: PrecioLista[]) {
  const suelta = lista.find((p) => p.tipo === 'foto')?.precio ?? Infinity;
  const paquetes = lista.filter((p) => p.tipo === 'paquete' && p.cantidad && p.cantidad > 1);
  const costo = new Array<number>(n + 1).fill(Infinity);
  const paso = new Array<{ paquete: number | null }>(n + 1).fill({ paquete: null });
  costo[0] = 0;
  for (let k = 1; k <= n; k++) {
    if (costo[k - 1] + suelta < costo[k]) {
      costo[k] = costo[k - 1] + suelta;
      paso[k] = { paquete: null };
    }
    for (const p of paquetes) {
      const antes = Math.max(0, k - p.cantidad!);
      if (costo[antes] + p.precio < costo[k]) {
        costo[k] = costo[antes] + p.precio;
        paso[k] = { paquete: p.cantidad };
      }
    }
  }
  // Reconstruye qué se compró
  const usados = new Map<number, number>();
  let sueltas = 0;
  for (let k = n; k > 0; ) {
    const s = paso[k];
    if (s.paquete) {
      usados.set(s.paquete, (usados.get(s.paquete) ?? 0) + 1);
      k = Math.max(0, k - s.paquete);
    } else {
      sueltas++;
      k--;
    }
  }
  const lineas: Linea[] = [];
  for (const [cant, veces] of [...usados].sort((a, b) => b[0] - a[0])) {
    const p = paquetes.find((x) => x.cantidad === cant)!;
    lineas.push({ titulo: `Paquete de ${cant} fotos`, cantidad: veces, unitario: p.precio });
  }
  if (sueltas) lineas.push({ titulo: 'Foto digital', cantidad: sueltas, unitario: suelta });
  return { total: costo[n], lineas, sueltasTotal: n * suelta };
}

/** Cómo se entregan las copias impresas de un evento. */
export type EntregaCopias = { minimo: number | null; retiro: boolean; lugar: string | null; envio: number | null };

export const totalCopias = (copias: Copia[]) => copias.reduce((s, c) => s + Math.max(1, Math.round(c.cant)), 0);

/**
 * 21/11 (Pablo): si una foto se pide impresa, la digital va de regalo. Se cobran solo las digitales sin copia;
 * las que tienen copia se entregan igual en digital.
 */
export function digitalesACobrar(fotos: string[], copias: Copia[]) {
  const conCopia = new Set(copias.map((c) => c.foto));
  return fotos.filter((id) => !conCopia.has(id)).length;
}

/** `envio`: costo a sumar una vez si las copias van a domicilio (null si las retira). */
export function cotizar(lista: PrecioLista[], fotos: number, copias: Copia[], pideTodas = false, envio: number | null = null): Cotizacion {
  const precioTodas = lista.find((p) => p.tipo === 'todas')?.precio ?? null;
  const dig = fotos > 0 ? mejorDigital(fotos, lista) : { total: 0, lineas: [] as Linea[], sueltasTotal: 0 };

  const usarTodas = precioTodas !== null && (pideTodas || (fotos > 0 && precioTodas <= dig.total));
  const lineas: Linea[] = usarTodas ? [{ titulo: 'Todas las fotos del evento', cantidad: 1, unitario: precioTodas! }] : [...dig.lineas];
  const digital = usarTodas ? precioTodas! : dig.total;

  // Copias impresas: precio por tamaño × cantidad
  const porTamano = new Map<string, number>();
  for (const c of copias) porTamano.set(c.tamano, (porTamano.get(c.tamano) ?? 0) + Math.max(1, Math.round(c.cant)));
  for (const [tamano, cant] of porTamano) {
    const p = lista.find((x) => x.tipo === 'copia' && x.tamano === tamano);
    if (p) lineas.push({ titulo: `Copia impresa ${tamano} cm`, cantidad: cant, unitario: p.precio });
  }
  if (envio && copias.length) lineas.push({ titulo: 'Envío a domicilio', cantidad: 1, unitario: envio });

  const total = lineas.reduce((s, l) => s + l.cantidad * l.unitario, 0);
  const extra = precioTodas !== null && !usarTodas && fotos > 0 ? precioTodas - dig.total : null;
  // Sugerir «todas» solo si la diferencia es chica (hasta la mitad de lo que ya lleva)
  const sugerirTodas = extra !== null && Number.isFinite(extra) && extra > 0 && extra <= dig.total * 0.5 ? extra : null;
  const base = Number.isFinite(dig.sueltasTotal) ? dig.sueltasTotal : 0;
  const ahorro = fotos > 0 && base > digital ? base - digital : 0;

  return { lineas, total: Number.isFinite(total) ? total : 0, todas: usarTodas, digital, sugerirTodas, ahorro };
}

export const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-AR')}`;

/** Comisión de la plataforma sobre una venta, en pesos enteros. */
export const comisionDe = (total: number, pct: number) => Math.max(0, Math.round((total * pct) / 100));
