/**
 * Hora de captura de una foto, leída de los datos EXIF del JPG (la guarda la cámara y
 * Lightroom la conserva al exportar; si se corrige con «Editar hora de captura», se lee la corregida).
 *
 * Alcanza con el principio del archivo (los EXIF están adelante): pasale los primeros ~256 KB.
 * La hora de la cámara no trae zona horaria: se toma como hora local de la computadora que sube.
 * Devuelve null si no es un JPG o no tiene la fecha.
 */
export function horaDeCaptura(buf: ArrayBuffer): Date | null {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let o = 2;
    while (o + 4 <= v.byteLength) {
      if (v.getUint8(o) !== 0xff) return null;
      const marca = v.getUint8(o + 1);
      if (marca === 0xda || marca === 0xd9) return null; // empezó la imagen: no hay EXIF
      const largo = v.getUint16(o + 2);
      // APP1 que empieza con "Exif\0\0"
      if (marca === 0xe1 && o + 10 <= v.byteLength && v.getUint32(o + 4) === 0x45786966) {
        return leerTiff(v, o + 10, Math.min(v.byteLength, o + 2 + largo));
      }
      o += 2 + largo;
    }
  } catch {
    // archivo raro o cortado
  }
  return null;
}

function leerTiff(v: DataView, t: number, fin: number): Date | null {
  const le = v.getUint16(t) === 0x4949; // "II" = little endian
  const u16 = (p: number) => v.getUint16(p, le);
  const u32 = (p: number) => v.getUint32(p, le);
  const buscar = (ifd: number, tag: number) => {
    const p = t + ifd;
    if (p + 2 > fin) return null;
    const n = u16(p);
    for (let i = 0; i < n; i++) {
      const e = p + 2 + i * 12;
      if (e + 12 > fin) break;
      if (u16(e) === tag) return e;
    }
    return null;
  };
  const texto = (e: number | null) => {
    if (e === null) return null;
    const n = u32(e + 4);
    const off = n <= 4 ? e + 8 : t + u32(e + 8);
    if (off + n > fin) return null;
    let s = '';
    for (let k = 0; k < n; k++) {
      const c = v.getUint8(off + k);
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s;
  };

  const ifd0 = u32(t + 4);
  let fecha: string | null = null;
  const ptr = buscar(ifd0, 0x8769); // sub-IFD de EXIF
  if (ptr !== null) {
    const exif = u32(ptr + 8);
    fecha = texto(buscar(exif, 0x9003)) || texto(buscar(exif, 0x9004)); // DateTimeOriginal / DateTimeDigitized
  }
  if (!fecha) fecha = texto(buscar(ifd0, 0x0132)); // DateTime (última modificación)
  if (!fecha) return null;

  const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(fecha);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isNaN(d.getTime()) || d.getFullYear() < 1990 ? null : d;
}

/** Orden «de la primera a la última»: por hora de captura (o de subida si no tiene), y si empatan, por número. */
const natural = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
export function compararCaptura(a: { tomada?: string | null; at: string; name: string }, b: { tomada?: string | null; at: string; name: string }) {
  const ta = Date.parse(a.tomada || a.at) || 0;
  const tb = Date.parse(b.tomada || b.at) || 0;
  return ta - tb || natural.compare(a.name, b.name);
}

/** Orden manual (arrastrar y soltar): primero las que tienen posición; las nuevas, al final por hora de captura. */
export function compararManual(
  a: { pos?: number | null; tomada?: string | null; at: string; name: string },
  b: { pos?: number | null; tomada?: string | null; at: string; name: string }
) {
  const pa = a.pos ?? Number.POSITIVE_INFINITY;
  const pb = b.pos ?? Number.POSITIVE_INFINITY;
  if (pa !== pb) return pa < pb ? -1 : 1;
  return compararCaptura(a, b);
}
