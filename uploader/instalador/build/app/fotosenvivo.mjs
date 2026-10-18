#!/usr/bin/env node
/**
 * Fotos en vivo — programa de subida para fotógrafos
 *
 * La primera vez se vincula con la cuenta del fotógrafo (muestra un código que se confirma
 * en fotosenvivo.com/panel/vincular). Después lista sus eventos, pide la carpeta, la vigila
 * y sube cada foto nueva achicada en la notebook. Nunca sube dos veces el mismo número de cámara.
 *
 * Uso: doble clic en "Fotos en vivo" (instalado) o  node fotosenvivo.mjs [--url https://…]
 * Pruebas contra otra web: --url o la variable FOTOSENVIVO_URL.
 */
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFile, execFileSync } from 'node:child_process';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import chokidar from 'chokidar';
import sharp from 'sharp';

const EXTENSIONES = new Set(['.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp', '.heic', '.heif']);
const LADO_WEB = 2048; // lo que ve el invitado al abrir y lo que descarga
const LADO_MINI = 720; // miniatura de la grilla
const CONCURRENCIA = 3;
const URL_POR_DEFECTO = 'https://fotosenvivo.com';

process.title = 'Fotos en vivo';

// ───────── configuración guardada en la notebook ─────────
const DIR_CONFIG = path.join(process.env.APPDATA || os.homedir(), 'FotosEnVivo');
const ARCHIVO_CONFIG = path.join(DIR_CONFIG, 'config.json');

function leerConfig() {
  try {
    return JSON.parse(fs.readFileSync(ARCHIVO_CONFIG, 'utf8'));
  } catch {
    return {};
  }
}
function guardarConfig(c) {
  fs.mkdirSync(DIR_CONFIG, { recursive: true });
  fs.writeFileSync(ARCHIVO_CONFIG, JSON.stringify(c, null, 2));
}

function arg(nombre) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

/** servidor.json junto al programa: lo escribe el armado del instalador (uploader/instalador/armar.ps1). */
function urlDelInstalador() {
  try {
    const f = path.join(path.dirname(fileURLToPath(import.meta.url)), 'servidor.json');
    return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')).url;
  } catch {
    return undefined;
  }
}

const config = leerConfig();
const URL_BASE = (arg('url') || process.env.FOTOSENVIVO_URL || urlDelInstalador() || URL_POR_DEFECTO).replace(/\/$/, '');
// El token vale solo para la web que lo dio
if (config.url !== URL_BASE) {
  delete config.token;
  config.url = URL_BASE;
}

// ───────── utilidades ─────────
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const preguntar = (q) => rl.question(q);
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const hora = () => new Date().toLocaleTimeString('es-AR', { hour12: false });
const log = (icono, msg) => console.log(`${hora()}  ${icono}  ${msg}`);

async function salirConError(msg) {
  console.error(`\n  ✗ ${msg}\n`);
  await preguntar('  Enter para cerrar…');
  process.exit(1);
}

async function api(ruta, opciones = {}) {
  const r = await fetch(`${URL_BASE}${ruta}`, {
    ...opciones,
    headers: { ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}), ...opciones.headers },
  }).catch(() => null);
  if (!r) return { ok: false, status: 0, data: { error: `No me pude conectar a ${URL_BASE}. Revisá internet.` } };
  const data = await r.json().catch(() => ({}));
  // Respuestas que no son de la galería (proxy, Vercel) traen otro formato de error
  if (!r.ok && typeof data.error !== 'string') data.error = `La web respondió con error ${r.status}`;
  return { ok: r.ok, status: r.status, data };
}

function abrirNavegador(url) {
  // explorer.exe abre la URL con el navegador predeterminado
  if (process.platform === 'win32') execFile('explorer.exe', [url], () => {});
}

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

// ───────── 1) vincular la notebook (una sola vez) ─────────
async function vincular() {
  const { ok, data } = await api('/api/programa/vincular', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ equipo: os.hostname() }),
  });
  if (!ok) return salirConError(data.error || 'No se pudo pedir el código de vinculación.');

  console.log('  Esta notebook todavía no está vinculada a tu cuenta.');
  console.log('');
  console.log(`  Tu código:   ${data.codigo}`);
  console.log('');
  console.log('  Confirmalo en tu panel (te abrimos el navegador):');
  console.log(`  ${data.url}`);
  console.log('');
  abrirNavegador(data.url);

  const hasta = new Date(data.expira).getTime();
  process.stdout.write('  Esperando que lo confirmes');
  while (Date.now() < hasta) {
    await esperar(2500);
    const r = await fetch(`${URL_BASE}/api/programa/vincular`, {
      headers: { Authorization: `Bearer ${data.secreto}` },
    }).catch(() => null);
    if (!r) continue; // sin internet un momento: sigue esperando
    const res = await r.json().catch(() => ({}));
    if (res.estado === 'pendiente') {
      process.stdout.write('.');
      continue;
    }
    console.log('');
    if (res.estado === 'listo') {
      config.token = res.token;
      guardarConfig(config);
      console.log(`\n  ✓ Vinculada a la cuenta de ${res.fotografo?.nombre || 'tu estudio'}.\n`);
      return;
    }
    return salirConError(res.error || 'No se pudo vincular.');
  }
  return salirConError('El código venció. Cerrá y volvé a abrir el programa para que te dé uno nuevo.');
}

// ───────── 2) elegir evento y carpeta ─────────
async function elegirEvento() {
  for (;;) {
    let r;
    try {
      r = await api('/api/programa/eventos');
    } catch (e) {
      return salirConError(`No me pude conectar a ${URL_BASE}. Revisá internet. (${e.message})`);
    }
    if (r.status === 401) {
      // Lo desvincularon desde el panel (o la cuenta no está habilitada): vincular de nuevo
      delete config.token;
      guardarConfig(config);
      await vincular();
      continue;
    }
    if (!r.ok) return salirConError(r.data.error || `Error ${r.status}`);

    const { fotografo, eventos } = r.data;
    console.log(`  ${fotografo.nombre}`);
    console.log('');
    if (!eventos.length) {
      console.log('  Todavía no tenés eventos. Crealo en el panel y volvé acá.');
      await preguntar('  Enter cuando lo hayas creado…');
      continue;
    }
    console.log('  Tus eventos:');
    eventos.forEach((e, i) => {
      const ultimo = e.slug === config.ultimoEvento ? '   ← el último que usaste' : '';
      console.log(`   ${String(i + 1).padStart(2)}. ${e.name}${ultimo}`);
    });
    console.log('');
    const porDefecto = eventos.findIndex((e) => e.slug === config.ultimoEvento);
    for (;;) {
      const resp = (
        await preguntar(`  Número del evento${porDefecto > -1 ? ` (Enter = ${porDefecto + 1})` : ''}: `)
      ).trim();
      const n = resp === '' && porDefecto > -1 ? porDefecto + 1 : Number(resp);
      if (Number.isInteger(n) && n >= 1 && n <= eventos.length) return eventos[n - 1];
      console.log(`  Escribí un número del 1 al ${eventos.length}.`);
    }
  }
}

/** Ventana de Windows para elegir carpeta; null si la cierran o no se puede abrir. */
function ventanaCarpeta(inicial) {
  if (process.platform !== 'win32') return null;
  const ps = `
    Add-Type -AssemblyName System.Windows.Forms
    $d = New-Object System.Windows.Forms.FolderBrowserDialog
    $d.Description = 'Elegí la carpeta donde caen las fotos del evento'
    $d.ShowNewFolderButton = $true
    if ($env:FEV_INICIAL) { $d.SelectedPath = $env:FEV_INICIAL }
    $f = New-Object System.Windows.Forms.Form
    $f.TopMost = $true
    if ($d.ShowDialog($f) -eq 'OK') { [Console]::OutputEncoding = [Text.Encoding]::UTF8; $d.SelectedPath }`;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], {
      encoding: 'utf8',
      env: { ...process.env, FEV_INICIAL: inicial || '' },
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || null;
  } catch {
    return null;
  }
}

async function elegirCarpeta() {
  const anterior = config.ultimaCarpeta && fs.existsSync(config.ultimaCarpeta) ? config.ultimaCarpeta : null;
  if (anterior) {
    console.log(`  Carpeta anterior: ${anterior}`);
    const r = (await preguntar('  Enter para usarla, o escribí "otra" para elegir otra: ')).trim().toLowerCase();
    if (!r) return anterior;
  } else {
    await preguntar('  Enter para elegir la carpeta de las fotos…');
  }
  for (;;) {
    const elegida = ventanaCarpeta(anterior);
    const carpeta =
      elegida ||
      (await preguntar('  Arrastrá acá la carpeta (o escribí la ruta) y Enter: ')).trim().replace(/^"|"$/g, '');
    if (carpeta && fs.existsSync(carpeta) && fs.statSync(carpeta).isDirectory()) return path.resolve(carpeta);
    console.log(`  No encuentro esa carpeta${carpeta ? `: ${carpeta}` : ''}. Probá de nuevo.`);
  }
}

// ───────── arranque ─────────
console.log('');
console.log('  FOTOS EN VIVO · subida automática');
console.log('  ─────────────────────────────────');
if (URL_BASE !== URL_POR_DEFECTO) console.log(`  (conectado a ${URL_BASE})`);
console.log('');

if (!config.token) await vincular();
const evento = await elegirEvento();
console.log('');
const CARPETA = await elegirCarpeta();
config.ultimoEvento = evento.slug;
config.ultimaCarpeta = CARPETA;
guardarConfig(config);

const yaSubidas = new Set();
{
  const r = await api(`/api/upload?evento=${encodeURIComponent(evento.slug)}`).catch((e) => ({ data: { error: e.message } }));
  if (!r.ok) await salirConError(r.data.error || `Error ${r.status}`);
  r.data.names.forEach((n) => yaSubidas.add(n));
}
rl.close();

console.log('');
console.log(`  Evento:   ${evento.name}`);
console.log(`  Galería:  ${URL_BASE}/e/${evento.slug}`);
console.log(`  Carpeta:  ${CARPETA}`);
console.log(`  Ya hay ${yaSubidas.size} fotos en la galería. Esperando fotos nuevas…  (cerrá la ventana para terminar)`);
console.log('');

// ───────── 3) cola de subida ─────────
const enCurso = new Set();
const cola = [];
let activos = 0;
let subidasSesion = 0;
let repetidas = 0;
let sinAcceso = false;

function encolar(archivo, inicial) {
  if (sinAcceso || !EXTENSIONES.has(path.extname(archivo).toLowerCase())) return;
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
  while (!sinAcceso && activos < CONCURRENCIA && cola.length) {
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
  if (sinAcceso) return;
  tarea.intento++;
  if (tarea.intento > 10) {
    enCurso.delete(tarea.numero);
    return log('✗', `${tarea.numero}: no se pudo subir (${e?.message || e}). Cerrá y abrí el programa para reintentar.`);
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

  // Achicar en la notebook: el invitado baja ~400 KB en vez de 20 MB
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

  const form = new FormData();
  form.set('evento', evento.slug);
  form.set('name', numero);
  form.set('w', String(web.info.width));
  form.set('h', String(web.info.height));
  form.set('color', color);
  form.set('web', new Blob([web.data], { type: 'image/jpeg' }), `${numero}.jpg`);
  form.set('thumb', new Blob([mini], { type: 'image/webp' }), `${numero}_t.webp`);

  const r = await api('/api/upload', { method: 'POST', body: form });
  if (r.status === 401) {
    // Desvincularon la notebook desde el panel: frenar todo
    sinAcceso = true;
    delete config.token;
    guardarConfig(config);
    log('✗', 'Esta notebook ya no tiene permiso para subir a este evento. Cerrá y abrí el programa para vincularla de nuevo.');
    return;
  }
  if (!r.ok) throw new Error(r.data.error || `Error ${r.status}`);

  yaSubidas.add(numero);
  enCurso.delete(numero);
  if (r.data.dup) {
    repetidas++;
    return log('·', `${numero} ya estaba en la galería`);
  }
  subidasSesion++;
  const kb = Math.round(web.data.length / 1024);
  log('✓', `${numero}  ${kb} KB  ${((Date.now() - t0) / 1000).toFixed(1)} s   · ${yaSubidas.size} en la galería`);
}

// ───────── 4) vigilar la carpeta ─────────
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
  if (cola.length + activos) console.log(`  Quedaron ${cola.length + activos} sin subir: volvé a abrir el programa y las sube.`);
  console.log('');
  process.exit(0);
});
