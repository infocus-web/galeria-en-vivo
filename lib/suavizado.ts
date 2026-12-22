/**
 * Difuminado de la muestra en los eventos de venta: lo elige el fotógrafo en cada evento (gv_events.suavizado).
 * El número es el desenfoque (sigma) sobre la muestra de 1200 px. Los límites también están en la base.
 */
export const SUAVIZADO_MIN = 2;
export const SUAVIZADO_MAX = 12;
export const SUAVIZADO_BASE = 6;
/** Hasta este nivel se avisa que la muestra queda poco protegida */
export const SUAVIZADO_BAJO = 3;

/** Nivel válido a partir de lo que venga (formulario o base). */
export function nivelSuavizado(v: unknown) {
  const n = Math.round(Number(v ?? SUAVIZADO_BASE));
  return Number.isFinite(n) && n > 0 ? Math.min(Math.max(n, SUAVIZADO_MIN), SUAVIZADO_MAX) : SUAVIZADO_BASE;
}

/**
 * El nivel va en el nombre del archivo (…_b6.jpg): al cambiarlo, la ruta cambia (no queda la vieja en la caché)
 * y se sabe qué fotos falta actualizar.
 */
export function rutasMuestra(eventId: string, fotoId: string, nivel: number) {
  return { web: `${eventId}/${fotoId}_b${nivel}.jpg`, thumb: `${eventId}/${fotoId}_b${nivel}t.jpg` };
}
