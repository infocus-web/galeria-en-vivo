import 'server-only';
import sharp from 'sharp';
import { leerHD, type FotoHD } from '@/lib/hd';
import { marcarCopia } from '@/lib/marca-de-agua';
import { BUCKET_VENTAS, db } from '@/lib/server';

/**
 * Pedacitos nítidos para la lupa del visor (lib/lupaNitida.ts), igual que Retrato Escolar (lupa/recorte.ts).
 * Se recortan de una copia limpia de 1600 px (nunca del original entero) y cada pedido devuelve como mucho
 * el 80 % del lado corto de la foto: la foto limpia nunca llega entera al navegador.
 * La copia se arma la primera vez desde la HD (Drive o bucket privado) y queda guardada en el bucket privado
 * (lupa/<web_path>) y en la memoria de la instancia, así las siguientes son rápidas.
 */
export const LADO_LUPA = 1600;
const LADO_MAXIMO_PEDACITO = 900;
const TAM_MAXIMO_RECORTE = 0.75;
const TAM_MINIMO_RECORTE = 0.05;
const LADO_MAXIMO_RELATIVO = 0.8;
export const ENCABEZADO_REGION = 'X-Lupa-Region';

type Fuente = { buffer: Buffer; ancho: number; alto: number };
type Region = { left: number; top: number; ancho: number; alto: number };

const MAX_FUENTES = 40;
const fuentes = new Map<string, Promise<Fuente>>();

/** Arma la copia limpia de 1600 px para la lupa. */
async function armarCopia(limpia: Buffer | Uint8Array) {
  return sharp(limpia, { failOn: 'none' })
    .rotate()
    .resize({ width: LADO_LUPA, height: LADO_LUPA, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
}

/**
 * 21/11: la copia de la lupa se deja lista al subir la foto (o al ponerle la marca), así la primera vez
 * no hay que bajar el original de Drive (tardaba unos 5 segundos). Si falla, se arma igual al usarla.
 */
export async function guardarCopiaLupa(webPath: string, limpia: Buffer | Uint8Array) {
  const { data } = await armarCopia(limpia);
  const { error } = await db().storage.from(BUCKET_VENTAS).upload(`lupa/${webPath}`, data, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error(error.message);
}

/** Guarda en memoria las últimas copias usadas (la más vieja sale primero). */
function recordar(clave: string, armar: () => Promise<Fuente>): Promise<Fuente> {
  const existente = fuentes.get(clave);
  if (existente) {
    fuentes.delete(clave);
    fuentes.set(clave, existente);
    return existente;
  }
  const promesa = armar();
  fuentes.set(clave, promesa);
  // Si falla, no queda guardado el error: el próximo pedido reintenta
  promesa.catch(() => {
    if (fuentes.get(clave) === promesa) fuentes.delete(clave);
  });
  while (fuentes.size > MAX_FUENTES) {
    const vieja = fuentes.keys().next().value;
    if (vieja === undefined) break;
    fuentes.delete(vieja);
  }
  return promesa;
}

/** Copia limpia de la foto para la lupa (en memoria; si no, la guardada; si no, se arma desde la HD). */
export function fuenteLupa(foto: FotoHD & { id: string; web_path: string }): Promise<Fuente> {
  return recordar(foto.id, async () => {
    const ruta = `lupa/${foto.web_path}`;
    const { data: guardada } = await db().storage.from(BUCKET_VENTAS).download(ruta);
    if (guardada) {
      const buffer = Buffer.from(await guardada.arrayBuffer());
      const meta = await sharp(buffer).metadata();
      if (meta.width && meta.height) return { buffer, ancho: meta.width, alto: meta.height };
    }
    const hd = await leerHD(foto);
    if (!hd) throw new Error('sin HD');
    const { data, info } = await armarCopia(hd);
    // Como mucho 2 s esperando que se guarde (solo la primera vez de cada foto)
    await Promise.race([
      db().storage.from(BUCKET_VENTAS).upload(ruta, data, { contentType: 'image/jpeg', upsert: true }),
      new Promise((ok) => setTimeout(ok, 2000)),
    ]);
    return { buffer: data, ancho: info.width, alto: info.height };
  });
}

/**
 * La misma copia con la marca de agua encima (lupa con aumento). Se arma una vez por foto y queda en memoria:
 * la marca cae siempre en el mismo lugar aunque se pidan pedacitos distintos.
 */
export function fuenteLupaConMarca(foto: FotoHD & { id: string; web_path: string }, texto: () => Promise<string>): Promise<Fuente> {
  return recordar(`${foto.id}|marca`, async () => {
    const [limpia, marca] = await Promise.all([fuenteLupa(foto), texto()]);
    return { ...limpia, buffer: await marcarCopia(limpia.buffer, marca) };
  });
}

/** Centro (cx, cy) y lado s pedidos, en fracciones de la foto. null si no son válidos. */
export function leerPedido(q: URLSearchParams) {
  const n = (k: string) => {
    const v = (q.get(k) ?? '').trim();
    return /^\d*\.?\d+$/.test(v) ? Number(v) : NaN;
  };
  const cx = n('cx');
  const cy = n('cy');
  const s = n('s');
  if (![cx, cy, s].every(Number.isFinite) || cx > 1 || cy > 1 || s <= 0 || s > 1) return null;
  return { cx, cy, s: Math.min(Math.max(s, TAM_MINIMO_RECORTE), TAM_MAXIMO_RECORTE) };
}

/** Región cuadrada en píxeles de la copia, dentro de la foto y nunca más del 80 % del lado corto. */
export function calcularRegion(f: { ancho: number; alto: number }, p: { cx: number; cy: number; s: number }): Region {
  const ladoMaximo = Math.max(1, Math.round(LADO_MAXIMO_RELATIVO * Math.min(f.ancho, f.alto)));
  const lado = Math.max(1, Math.min(Math.round(p.s * f.ancho), f.ancho, f.alto, ladoMaximo));
  const left = Math.min(Math.max(Math.round(p.cx * f.ancho - lado / 2), 0), f.ancho - lado);
  const top = Math.min(Math.max(Math.round(p.cy * f.alto - lado / 2), 0), f.alto - lado);
  return { left, top, ancho: lado, alto: lado };
}

/** JPEG chico con la región pedida y los encabezados que el navegador usa para ubicarlo. */
export async function recorte(f: Fuente, r: Region) {
  let img = sharp(f.buffer).extract({ left: r.left, top: r.top, width: r.ancho, height: r.alto });
  if (r.ancho > LADO_MAXIMO_PEDACITO) img = img.resize({ width: LADO_MAXIMO_PEDACITO, height: LADO_MAXIMO_PEDACITO, fit: 'inside' });
  const cuerpo = await img.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(cuerpo), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
      [ENCABEZADO_REGION]: [r.left, r.top, r.ancho, r.alto, f.ancho, f.alto].join(','),
      'Access-Control-Expose-Headers': ENCABEZADO_REGION,
      'X-Robots-Tag': 'noindex',
    },
  });
}
