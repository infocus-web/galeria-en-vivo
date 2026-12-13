import 'server-only';
import sharp from 'sharp';
import { medidasPapel, recorteEnPixeles, type Encuadre } from '@/lib/encuadre';

/**
 * Aplica el encuadre (y el blanco y negro) que eligió el invitado sobre el original. Sin encuadre, el archivo va tal cual.
 */
export async function prepararCopia(datos: Uint8Array, tamano: string, e?: Encuadre): Promise<Uint8Array> {
  const medidas = medidasPapel(tamano);
  if (!e || !medidas) return datos;
  const meta = await sharp(datos, { failOn: 'none' }).metadata();
  let ancho = meta.width ?? 0;
  let alto = meta.height ?? 0;
  if ((meta.orientation ?? 1) >= 5) [ancho, alto] = [alto, ancho]; // la foto se ve girada: se recorta sobre cómo se ve
  if (!ancho || !alto) return datos;
  let img = sharp(datos, { failOn: 'none' }).rotate().extract(recorteEnPixeles(e, medidas, ancho, alto));
  // Blanco y negro en RGB (los laboratorios esperan JPG en color); en color se conserva el perfil del original
  img = e.byn ? img.grayscale().toColourspace('srgb') : img.keepIccProfile();
  return new Uint8Array(await img.jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).toBuffer());
}
