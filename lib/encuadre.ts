/**
 * 13/12/2026 (Pablo): encuadre y blanco y negro de las copias impresas, traído de Retrato Escolar.
 * El invitado elige, sobre la muestra, qué parte de la foto se imprime (marco con la proporción real del papel)
 * y si va en blanco y negro. Se guarda solo el recuadro (0-1, relativo a la foto) dentro de la copia de la venta;
 * el recorte del original lo hace el servidor cuando el fotógrafo descarga las copias para imprimir.
 * Funciones puras: las usan el navegador y el servidor.
 */

export type Encuadre = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Pasó el zoom recomendado y aceptó que la calidad de esa copia queda bajo su responsabilidad. */
  aceptaRiesgo?: true;
  /** Imprimir en blanco y negro. */
  byn?: true;
};

/** Zoom hasta el que no se avisa nada (los originales de cámara aguantan bien el doble en copias comunes). */
export const ZOOM_RECOMENDADO = 2;
/** Máximo absoluto del zoom, solo aceptando la responsabilidad. */
export const ZOOM_TOPE = 3;
/** Lado mínimo del recuadro (5 % de la foto): más chico no tiene sentido y frena valores raros. */
const LADO_MINIMO = 0.05;

const redondear = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Medidas del papel a partir del tamaño que cargó el fotógrafo («13x18», «15 x 21», «20X30»): [lado corto, lado largo].
 * null si no se entiende: en ese caso la copia no se puede encuadrar (se imprime como siempre).
 */
export function medidasPapel(tamano: string | null | undefined): [number, number] | null {
  const m = /(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/i.exec(String(tamano || ''));
  if (!m) return null;
  const a = Number(m[1].replace(',', '.'));
  const b = Number(m[2].replace(',', '.'));
  if (!(a > 0) || !(b > 0)) return null;
  return [Math.min(a, b), Math.max(a, b)];
}

/**
 * Lo que manda el navegador → recuadro limpio, null (sin encuadre: se imprime como siempre) o 'invalido'.
 * Tolera un desborde mínimo por redondeo y lo recorta a los bordes de la foto.
 */
export function validarEncuadre(entrada: unknown): Encuadre | null | 'invalido' {
  if (entrada === undefined || entrada === null) return null;
  if (typeof entrada !== 'object') return 'invalido';
  const e = entrada as Record<string, unknown>;
  const [x, y, w, h] = [e.x, e.y, e.w, e.h].map((v) => Number(v));
  if (![x, y, w, h].every(Number.isFinite)) return 'invalido';
  const tol = 0.002;
  if (x < -tol || y < -tol || w < LADO_MINIMO || h < LADO_MINIMO || w > 1 + tol || h > 1 + tol) return 'invalido';
  if (x + w > 1 + tol || y + h > 1 + tol) return 'invalido';
  const cx = Math.min(Math.max(x, 0), 1 - LADO_MINIMO);
  const cy = Math.min(Math.max(y, 0), 1 - LADO_MINIMO);
  const limpio: Encuadre = { x: redondear(cx), y: redondear(cy), w: redondear(Math.min(w, 1 - cx)), h: redondear(Math.min(h, 1 - cy)) };
  if (e.aceptaRiesgo === true) limpio.aceptaRiesgo = true;
  if (e.byn === true) limpio.byn = true;
  return limpio;
}

/** ¿Es un encuadre completo de la foto en color? Entonces no hace falta guardarlo. */
export const esNeutro = (e: Encuadre) => !e.byn && e.x <= 0.001 && e.y <= 0.001 && e.w >= 0.999 && e.h >= 0.999;

/**
 * Recuadro final para imprimir, en píxeles del original: el mismo centro, con la proporción EXACTA del papel
 * (por si el original tiene otra medida que la muestra o el navegador mandó algo apenas corrido).
 */
export function recorteEnPixeles(e: Encuadre, medidas: [number, number], ancho: number, alto: number) {
  let pw = e.w * ancho;
  let ph = e.h * alto;
  const proporcion = medidas[1] / medidas[0];
  const objetivo = pw >= ph ? proporcion : 1 / proporcion; // ancho / alto buscado
  if (pw / ph > objetivo) pw = ph * objetivo;
  else ph = pw / objetivo;
  const cx = (e.x + e.w / 2) * ancho;
  const cy = (e.y + e.h / 2) * alto;
  const width = Math.max(1, Math.min(ancho, Math.round(pw)));
  const height = Math.max(1, Math.min(alto, Math.round(ph)));
  const left = Math.min(Math.max(Math.round(cx - width / 2), 0), ancho - width);
  const top = Math.min(Math.max(Math.round(cy - height / 2), 0), alto - height);
  return { left, top, width, height };
}

/** Estilos para mostrar solo la parte elegida de una miniatura (fondo agrandado y corrido). */
export function estiloVista(src: string, e: Encuadre, w: number, h: number, alto = 64) {
  const proporcion = (e.w * (w || 3)) / (e.h * (h || 2));
  return {
    width: Math.round(alto * proporcion),
    height: alto,
    backgroundImage: `url("${src.replace(/"/g, '%22')}")`,
    backgroundSize: `${100 / e.w}% ${100 / e.h}%`,
    backgroundPosition: `${e.w < 1 ? (e.x / (1 - e.w)) * 100 : 0}% ${e.h < 1 ? (e.y / (1 - e.h)) * 100 : 0}%`,
    filter: e.byn ? 'grayscale(1)' : undefined,
  };
}
