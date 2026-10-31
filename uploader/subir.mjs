#!/usr/bin/env node
/**
 * Galería en vivo — script de subida
 *
 * Vigila una carpeta y cada foto nueva que aparece la achica en la notebook y la
 * manda a la galería. Nunca sube dos veces el mismo número de cámara: si una foto ya
 * subida se vuelve a exportar retocada (mismo número, archivo distinto), la manda como
 * «reexportada» y queda en espera en el panel hasta que decidís reemplazar o subir como nueva.
 *
 * Uso:
 *   node subir.mjs --evento miriams-lunch-k7q4p --carpeta "C:\Fotos\Export"
 *
 * Necesita un archivo .env (ver .env.example) con GALERIA_URL y ADMIN_PASSWORD.
 */
import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import chokidar from 'chokidar';
import sharp from 'sharp';

const EXTENSIONES = new Set(['.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp', '.heic', '.heif']);
const LADO_WEB = 2048; // lo que ve el invitado al abrir y lo que descarga
const LADO_MINI = 720; // miniatura de la grilla
const CONCURRENCIA = Math.max(1, Number(process.env.CONCURRENCIA) || 3);

// ───────── argumentos ─────────
function arg(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}
const SLUG = arg('evento');
const CARPETA = arg('carpeta') ? path.resolve(arg('carpeta')) : undefined;
const URL_BASE = (process.env.GALERIA_URL || '').replace(/\/$/, '');
const CLAVE = process.env.ADMIN_PASSWORD || '';

if (!SLUG || !CARPETA) {
  console.log('\nUso: node subir.mjs --evento <codigo-del-evento> --carpeta "<carpeta de fotos>"\n');
  process.exit(1);
}
if (!fs.existsSync(CARPETA) || !fs.statSync(CARPETA).isDirectory()) {
  console.error(`\n✗ No existe la carpeta: ${CARPETA}\n`);
  process.exit(1);
}
if (!URL_BASE || !CLAVE) {
  console.error('\n✗ Falta el archivo .env con GALERIA_URL y ADMIN_PASSWORD (ver .env.example)\n');
  process.exit(1);
}

// ───────── utilidades ─────────
const hora = () => new Date().toLocaleTimeString('es-AR', { hour12: false });
const log = (icono, msg) => console.log(`${hora()}  ${icono}  ${msg}`);
const auth = { Authorization: `Bearer ${CLAVE}` };

/**
 * Número de cámara = nombre del archivo sin extensión, en mayúsculas.
 * "DSC_1234.jpg", "dsc_1234.JPG" y "DSC_1234 (1).jpg" cuentan como la misma foto.
 */
function numeroDeCamara(archivo) {
  return path
    .basename(archivo, path.extname(archivo))
    .replace(/\s*\(\d+\)$/, '')
    .trim()
    .toUpperCase();
}

// ───────── arranque ─────────
let evento;
const yaSubidas = new Set();
// número → firma ("tamaño:fecha") del archivo que ya está en la galería o en espera
const conocidas = new Map();
// Fotos que están en la galería sin hora de captura: se completa leyendo el archivo
const sinHora = new Set();
try {
  const r = await fetch(`${URL_BASE}/api/upload?evento=${encodeURIComponent(SLUG)}`, { headers: auth });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error(`\n✗ ${data.error || `Error ${r.status}`}\n`);
    process.exit(1);
  }
  evento = data.event;
  data.names.forEach((n) => yaSubidas.add(n));
  Object.entries(data.fuentes || {}).forEach(([n, f]) => conocidas.set(n, f));
  (data.sinHora || []).forEach((n) => sinHora.add(n));
} catch (e) {
  console.error(`\n✗ No me pude conectar a ${URL_BASE}: ${e.message}\n`);
  process.exit(1);
}

console.log('');
console.log(`  Evento:   ${evento.name}`);
console.log(`  Galería:  ${URL_BASE}/e/${evento.slug}`);
console.log(`  Carpeta:  ${CARPETA}`);
console.log(`  Ya hay ${yaSubidas.size} fotos en la galería. Esperando fotos nuevas…  (Ctrl+C para terminar)`);
console.log('');

// ───────── cola de subida ─────────
const enCurso = new Set();
const cola = [];
let activos = 0;
let subidasSesion = 0;
let repetidas = 0;

// ───────── hora de captura (EXIF) ─────────
/** Hora en que se sacó la foto, leída del EXIF del JPG (hora local de esta notebook). null si no la tiene. */
function horaDeCaptura(archivo) {
  let buf;
  try {
    const fd = fs.openSync(archivo, 'r');
    buf = Buffer.alloc(256 * 1024);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    buf = buf.subarray(0, n);
  } catch {
    return null;
  }
  try {
    if (buf.length < 4 || buf.readUInt16BE(0) !== 0xffd8) return null;
    let o = 2;
    while (o + 4 <= buf.length) {
      if (buf[o] !== 0xff) return null;
      const marca = buf[o + 1];
      if (marca === 0xda || marca === 0xd9) return null;
      const largo = buf.readUInt16BE(o + 2);
      if (marca === 0xe1 && o + 10 <= buf.length && buf.readUInt32BE(o + 4) === 0x45786966) {
        const t = o + 10;
        const fin = Math.min(buf.length, o + 2 + largo);
        const le = buf.readUInt16BE(t) === 0x4949;
        const u16 = (p) => (le ? buf.readUInt16LE(p) : buf.readUInt16BE(p));
        const u32 = (p) => (le ? buf.readUInt32LE(p) : buf.readUInt32BE(p));
        const buscar = (ifd, tag) => {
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
        const texto = (e) => {
          if (e === null) return null;
          const n = u32(e + 4);
          const off = n <= 4 ? e + 8 : t + u32(e + 8);
          if (off + n > fin) return null;
          return buf.toString('latin1', off, off + n).replace(/\0.*$/, '');
        };
        const ifd0 = u32(t + 4);
        let fecha = null;
        const ptr = buscar(ifd0, 0x8769);
        if (ptr !== null) {
          const exif = u32(ptr + 8);
          fecha = texto(buscar(exif, 0x9003)) || texto(buscar(exif, 0x9004));
        }
        if (!fecha) fecha = texto(buscar(ifd0, 0x0132));
        const m = fecha && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(fecha);
        if (!m) return null;
        const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
        return Number.isNaN(d.getTime()) || d.getFullYear() < 1990 ? null : d.toISOString();
      }
      o += 2 + largo;
    }
  } catch {
    // archivo raro o cortado
  }
  return null;
}

// Horas de captura de fotos ya subidas, que se mandan de a tandas
const horasPendientes = {};
let timerHoras;
function mandarHoras() {
  clearTimeout(timerHoras);
  timerHoras = setTimeout(async () => {
    const horas = { ...horasPendientes };
    if (!Object.keys(horas).length) return;
    for (const n of Object.keys(horas)) delete horasPendientes[n];
    try {
      const r = await fetch(`${URL_BASE}/api/upload`, {
        method: 'PATCH',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ evento: evento.slug, horas }),
      });
      const res = await r.json().catch(() => ({}));
      if (res.actualizadas) log('🕒', `Hora de captura completada en ${res.actualizadas} fotos que ya estaban`);
    } catch {
      // sin señal: no es grave, la galería las ordena por hora de subida
    }
  }, 2000);
}

/** Firma del archivo: tamaño + fecha de modificación (igual que la subida desde el navegador). */
function firmaDe(archivo) {
  try {
    const st = fs.statSync(archivo);
    return `${st.size}:${Math.floor(st.mtimeMs)}`;
  } catch {
    return null;
  }
}

function encolar(archivo, inicial) {
  if (!EXTENSIONES.has(path.extname(archivo).toLowerCase())) return;
  const numero = numeroDeCamara(archivo);
  if (!numero) return;
  const firma = firmaDe(archivo);
  if (enCurso.has(numero)) return;
  let reexportada = false;
  if (yaSubidas.has(numero) && sinHora.has(numero)) {
    sinHora.delete(numero);
    const hora = horaDeCaptura(archivo);
    if (hora) {
      horasPendientes[numero] = hora;
      mandarHoras();
    }
  }
  if (yaSubidas.has(numero)) {
    const antes = conocidas.get(numero);
    // Foto subida antes de que existiera la firma: la de ahora queda como referencia
    if (!antes && firma) conocidas.set(numero, firma);
    if (!antes || !firma || antes === firma) {
      repetidas++;
      if (!inicial) log('·', `${numero} ya está en la galería, no se sube de nuevo`);
      return;
    }
    reexportada = true;
    log('↻', `${numero} se volvió a exportar: va al panel para que decidas`);
  }
  enCurso.add(numero);
  cola.push({ archivo, numero, intento: 0, firma, reexportada });
  siguiente();
}

function siguiente() {
  while (activos < CONCURRENCIA && cola.length) {
    const tarea = cola.shift();
    activos++;
    procesar(tarea)
      .catch((e) => reintentar(tarea, e))
      .finally(() => {
        activos--;
        siguiente();
      });
  }
}

function reintentar(tarea, e) {
  tarea.intento++;
  if (tarea.intento > 10) {
    enCurso.delete(tarea.numero);
    return log('✗', `${tarea.numero}: no se pudo subir (${e?.message || e}). Reiniciá el script para reintentar.`);
  }
  const demora = Math.min(60, 2 ** tarea.intento) * 1000;
  log('!', `${tarea.numero}: ${e?.message || e} — reintento en ${demora / 1000} s`);
  setTimeout(() => {
    if (!fs.existsSync(tarea.archivo)) {
      enCurso.delete(tarea.numero);
      return log('·', `${tarea.numero} ya no está en la carpeta, se descarta`);
    }
    cola.push(tarea);
    siguiente();
  }, demora);
}

async function procesar({ archivo, numero, firma, reexportada }) {
  const t0 = Date.now();

  // 1) Achicar en la notebook: el invitado baja ~400 KB en vez de 20 MB
  const base = sharp(archivo, { failOn: 'none' }).rotate(); // respeta la orientación de la cámara
  const [web, mini] = await Promise.all([
    base
      .clone()
      .resize(LADO_WEB, LADO_WEB, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85, mozjpeg: true, progressive: true })
      .toBuffer({ resolveWithObject: true }),
    base
      .clone()
      .resize(LADO_MINI, LADO_MINI, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 72 })
      .toBuffer(),
  ]);
  const px = await sharp(mini).resize(1, 1).removeAlpha().raw().toBuffer();
  const color = `#${[...px].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

  // 2) Mandar a la galería (la web la guarda y avisa a los celulares)
  const form = new FormData();
  form.set('evento', evento.slug);
  form.set('name', numero);
  form.set('w', String(web.info.width));
  form.set('h', String(web.info.height));
  form.set('color', color);
  if (firma) form.set('fuente', firma);
  const tomada = horaDeCaptura(archivo);
  if (tomada) form.set('tomada', tomada);
  if (reexportada) form.set('reexportada', '1');
  form.set('web', new Blob([web.data], { type: 'image/jpeg' }), `${numero}.jpg`);
  form.set('thumb', new Blob([mini], { type: 'image/webp' }), `${numero}_t.webp`);

  const r = await fetch(`${URL_BASE}/api/upload`, { method: 'POST', headers: auth, body: form });
  const res = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(res.error || `Error ${r.status}`);

  yaSubidas.add(numero);
  enCurso.delete(numero);
  if (firma) conocidas.set(numero, firma);
  if (res.pendiente) {
    return log('⏸', `${numero} retocada: en espera en el panel (reemplazar o subir como nueva)`);
  }
  if (res.dup) {
    repetidas++;
    return log('·', `${numero} ya estaba en la galería`);
  }
  subidasSesion++;
  const kb = Math.round(web.data.length / 1024);
  log('✓', `${numero}  ${kb} KB  ${((Date.now() - t0) / 1000).toFixed(1)} s   · ${yaSubidas.size} en la galería`);
}

// ───────── vigilar la carpeta ─────────
let escaneoInicial = true;
chokidar
  .watch(CARPETA, {
    ignoreInitial: false,
    depth: 5,
    ignored: (p) => path.basename(p).startsWith('.'),
    // espera a que la cámara / Lightroom termine de escribir el archivo
    awaitWriteFinish: { stabilityThreshold: 1200, pollInterval: 200 },
  })
  .on('add', (archivo) => encolar(archivo, escaneoInicial))
  // Lightroom pisó un archivo que ya estaba (reexportación con el mismo nombre)
  .on('change', (archivo) => encolar(archivo, false))
  .on('ready', () => {
    escaneoInicial = false;
    const pendientes = cola.length + activos;
    if (pendientes) log('↑', `Subiendo ${pendientes} fotos que ya estaban en la carpeta…`);
    if (repetidas) log('·', `${repetidas} fotos de la carpeta ya estaban en la galería (se saltean)`);
  })
  .on('error', (e) => log('!', `Error vigilando la carpeta: ${e.message}`));

process.on('SIGINT', () => {
  console.log(`\n\n  Listo. Subidas en esta sesión: ${subidasSesion}. Total en la galería: ${yaSubidas.size}.`);
  if (cola.length + activos) console.log(`  Quedaron ${cola.length + activos} sin subir: volvé a correr el script y las sube.`);
  console.log('');
  process.exit(0);
});
