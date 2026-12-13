/**
 * Reconocimiento de caras en el navegador (librería Human, se baja de jsDelivr solo cuando se usa).
 * Lo usan el panel del fotógrafo (analiza las fotos del evento) y la galería (analiza la selfie en el celular).
 * Nada de esto pasa por el servidor: al servidor solo llega la huella numérica de cada cara.
 */

const VERSION = '3.3.6';
const BASE = `https://cdn.jsdelivr.net/npm/@vladmandic/human@${VERSION}`;
/** Caras muy chicas en la foto (menos de este lado, en px) dan huellas poco confiables: se saltean. */
const LADO_MINIMO = 44;
/** Lado máximo de la imagen que se analiza (más grande no mejora y tarda más). */
const LADO_ANALISIS = 1600;

type Cara = { embedding?: number[]; box: [number, number, number, number]; score: number; faceScore?: number };
type HumanInstancia = {
  load: () => Promise<void>;
  warmup: () => Promise<unknown>;
  detect: (input: HTMLCanvasElement) => Promise<{ face: Cara[] }>;
};

let cargando: Promise<HumanInstancia> | null = null;

/** Carga la librería y los modelos una sola vez por página. */
export function prepararCaras(): Promise<HumanInstancia> {
  if (cargando) return cargando;
  cargando = (async () => {
    const url = `${BASE}/dist/human.esm.js`;
    const mod = await import(/* webpackIgnore: true */ url);
    const Human = mod.Human ?? mod.default;
    const human = new Human({
      modelBasePath: `${BASE}/models/`,
      backend: 'webgl',
      debug: false,
      cacheSensitivity: 0,
      filter: { enabled: false },
      face: {
        enabled: true,
        detector: { rotation: true, maxDetected: 30, minConfidence: 0.45, return: false },
        mesh: { enabled: true },
        iris: { enabled: false },
        description: { enabled: true },
        emotion: { enabled: false },
        antispoof: { enabled: false },
        liveness: { enabled: false },
        attention: { enabled: false },
      },
      body: { enabled: false },
      hand: { enabled: false },
      object: { enabled: false },
      gesture: { enabled: false },
      segmentation: { enabled: false },
    }) as HumanInstancia;
    await human.load();
    return human;
  })();
  cargando.catch(() => {
    cargando = null; // si falló (sin señal), se puede reintentar
  });
  return cargando;
}

/** Dibuja la imagen en un canvas de como mucho LADO_ANALISIS px. */
function aCanvas(img: CanvasImageSource & { width: number; height: number }) {
  const escala = Math.min(1, LADO_ANALISIS / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Huellas de todas las caras (de tamaño suficiente) de una imagen, de la más grande a la más chica. */
async function huellasDe(canvas: HTMLCanvasElement): Promise<number[][]> {
  const human = await prepararCaras();
  const { face } = await human.detect(canvas);
  return face
    .filter((f) => f.embedding?.length && f.box[2] >= LADO_MINIMO && f.box[3] >= LADO_MINIMO)
    .sort((a, b) => b.box[2] * b.box[3] - a.box[2] * a.box[3])
    .map((f) => Array.from(f.embedding!));
}

/** Baja una foto (con permiso CORS) y devuelve las huellas de sus caras. */
export async function huellasDeUrl(url: string): Promise<number[][]> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  await new Promise<void>((ok, mal) => {
    img.onload = () => ok();
    img.onerror = () => mal(new Error('No se pudo cargar la foto'));
    img.src = url;
  });
  return huellasDe(aCanvas(img));
}

/** Huella de la cara principal (la más grande) de la selfie del invitado, o null si no hay cara. */
export async function huellaDeSelfie(archivo: File): Promise<number[] | null> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' } as ImageBitmapOptions).catch(() => createImageBitmap(archivo));
  try {
    const [principal] = await huellasDe(aCanvas(bmp));
    return principal ?? null;
  } finally {
    bmp.close();
  }
}
