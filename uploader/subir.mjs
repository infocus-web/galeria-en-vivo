#!/usr/bin/env node
/**
 * Galería en vivo — script de subida
 *
 * Vigila una carpeta y cada foto nueva que aparece la achica en la notebook y la
 * manda a la galería. Nunca sube dos veces el mismo número de cámara.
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
try {
  const r = await fetch(`${URL_BASE}/api/upload?evento=${encodeURIComponent(SLUG)}`, { headers: auth });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error(`\n✗ ${data.error || `Error ${r.status}`}\n`);
    process.exit(1);
  }
  evento = data.event;
  data.names.forEach((n) => yaSubidas.add(n));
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

function encolar(archivo, inicial) {
  if (!EXTENSIONES.has(path.extname(archivo).toLowerCase())) return;
  const numero = numeroDeCamara(archivo);
  if (!numero) return;
  if (yaSubidas.has(numero) || enCurso.has(numero)) {
    repetidas++;
    if (!inicial) log('·', `${numero} ya está en la galería, no se sube de nuevo`);
    return;
  }
  enCurso.add(numero);
  cola.push({ archivo, numero, intento: 0 });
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

async function procesar({ archivo, numero }) {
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
  form.set('web', new Blob([web.data], { type: 'image/jpeg' }), `${numero}.jpg`);
  form.set('thumb', new Blob([mini], { type: 'image/webp' }), `${numero}_t.webp`);

  const r = await fetch(`${URL_BASE}/api/upload`, { method: 'POST', headers: auth, body: form });
  const res = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(res.error || `Error ${r.status}`);

  yaSubidas.add(numero);
  enCurso.delete(numero);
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
