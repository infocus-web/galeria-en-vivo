import 'server-only';
import path from 'node:path';
import sharp from 'sharp';

// Tipografía incluida en el proyecto (licencia OFL): los servidores de Vercel no traen fuentes instaladas.
// next.config.mjs la incluye en la función de /api/upload.
const FUENTE = path.join(process.cwd(), 'lib/fuentes/Inter-Bold.ttf');

// 01/11: la muestra se veía demasiado nítida (servía como foto final con una captura de pantalla).
// Ahora es más chica, un poco suavizada y más comprimida: alcanza para elegir, la nitidez real se ve con la lupa.
const LADO_MUESTRA = 1200; // lo que ve el invitado al abrir una foto en venta
// 21/11: Pablo pidió la muestra bien difuminada (6). La miniatura lleva el mismo efecto, proporcional a su tamaño.
const SUAVIZADO_MUESTRA = 6; // desenfoque (sigma de sharp) de la muestra grande
const SUAVIZADO_MINI = 3.6; // mismo desenfoque relativo en la miniatura (6 × 720 / 1200)
const LADO_MINI = 720; // miniatura de la grilla

function escapar(texto: string) {
  return texto.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** Un «azulejo» con el nombre del estudio inclinado, que después se repite sobre toda la foto. */
async function azulejo(texto: string, anchoFoto: number) {
  const tamano = Math.max(16, Math.round(anchoFoto / 26));
  const markup = escapar(texto.toUpperCase());
  const capa = (color: string, alfa: string) =>
    sharp({
      text: {
        text: `<span foreground="${color}" alpha="${alfa}" letter_spacing="2048">${markup}</span>`,
        fontfile: FUENTE,
        font: `Inter Bold ${tamano}`,
        rgba: true,
        dpi: 72,
      },
    })
      .png()
      .toBuffer();

  // Sombra oscura suave + texto blanco: se lee sobre fotos claras y oscuras
  const [sombra, blanco] = await Promise.all([capa('#000000', '20%'), capa('#ffffff', '46%')]);
  const { width = 0, height = 0 } = await sharp(blanco).metadata();
  const margen = Math.round(tamano * 1.4);
  const conSombra = await sharp({ create: { width: width + 2, height: height + 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: sombra, left: 2, top: 2 },
      { input: blanco, left: 0, top: 0 },
    ])
    .png()
    .toBuffer();

  return sharp(conSombra)
    .extend({ top: margen, bottom: margen, left: margen, right: margen, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .rotate(-28, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

async function conMarca(foto: Buffer, lado: number, texto: string, calidad: number, suavizado = 0) {
  let base = sharp(foto, { failOn: 'none' })
    .rotate()
    .resize({ width: lado, height: lado, fit: 'inside', withoutEnlargement: true });
  if (suavizado > 0.3) base = base.blur(suavizado);
  const { data, info } = await base
    .toBuffer({ resolveWithObject: true });
  const capa = await azulejo(texto, info.width);
  const out = await sharp(data).composite([{ input: capa, tile: true, blend: 'over' }]).jpeg({ quality: calidad, mozjpeg: true }).toBuffer();
  return { data: out, width: info.width, height: info.height };
}

/** La copia nítida de la lupa con la marca de agua encima, sin difuminar (lupa con aumento). */
export async function marcarCopia(copia: Buffer, textoMarca: string) {
  const { width = 1600 } = await sharp(copia).metadata();
  const capa = await azulejo(textoMarca.trim() || 'Fotos en vivo', width);
  return sharp(copia).composite([{ input: capa, tile: true, blend: 'over' }]).jpeg({ quality: 90 }).toBuffer();
}

/**
 * Versiones para mostrar de una foto en venta: muestra grande y miniatura, las dos con marca de agua.
 * La foto limpia (la que se compra) se guarda aparte, en el bucket privado.
 */
export async function versionesConMarca(foto: Buffer, textoMarca: string) {
  const texto = textoMarca.trim() || 'Fotos en vivo';
  const [muestra, mini] = await Promise.all([conMarca(foto, LADO_MUESTRA, texto, 68, SUAVIZADO_MUESTRA), conMarca(foto, LADO_MINI, texto, 72, SUAVIZADO_MINI)]);
  return { muestra, mini };
}
