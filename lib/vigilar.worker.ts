/**
 * Subida automática desde el navegador (corre en un Web Worker).
 *
 * Revisa cada pocos segundos la carpeta que eligió el fotógrafo, espera a que cada
 * archivo termine de escribirse, lo achica igual que el script de la notebook
 * (2048 px + miniatura 720 px) y lo manda a /api/upload con la sesión del navegador.
 * Nunca sube dos veces el mismo número de cámara. Si una foto ya subida se vuelve a exportar
 * (mismo número, archivo distinto), la manda como «reexportada»: queda en espera en el panel
 * hasta que el fotógrafo decide si reemplaza la original o sube como foto nueva.
 *
 * Mensajes que recibe:  { tipo: 'empezar', dir, slug }  ·  { tipo: 'parar' }
 * Mensajes que manda:   { tipo: 'estado', ... }  ·  { tipo: 'foto', nombre, estado, msg? }
 */

export type EstadoFoto = 'subiendo' | 'ok' | 'repetida' | 'pendiente' | 'error';
export type MensajeWorker =
  | { tipo: 'estado'; estado: 'conectando' | 'vigilando' | 'detenido' | 'error'; msg?: string; enGaleria?: number; enCola?: number }
  | { tipo: 'foto'; nombre: string; estado: EstadoFoto; msg?: string };

import { horaDeCaptura } from './exif';

type DirHandle = {
  name: string;
  kind: 'directory';
  values(): AsyncIterable<DirHandle | FileHandle>;
};
type FileHandle = { name: string; kind: 'file'; getFile(): Promise<File> };

const ctx = self as unknown as { postMessage(m: MensajeWorker): void; onmessage: ((e: MessageEvent) => void) | null };

const LADO_WEB = 2048;
const LADO_MINI = 720;
const CONCURRENCIA = 3;
const CADA_MS = 3000;
const PROFUNDIDAD = 3;
// Lo que el navegador puede abrir; RAW y HEIC no (se exportan a JPG desde Lightroom)
const EXTENSIONES = /\.(jpe?g|png|webp)$/i;

let slug = '';
let dir: DirHandle | null = null;
let activo = false;
let vuelta = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const enGaleria = new Set<string>();
const enCurso = new Set<string>();
const descartadas = new Set<string>(); // fallaron muchas veces o no se pueden abrir: no se reintentan solas
const vistas = new Map<string, string>(); // número → "tamaño:fecha" de la última revisión
// número → firma del archivo que ya está en la galería (o en espera). Si el archivo cambia, es una reexportación.
const conocidas = new Map<string, string>();
// Fotos que están en la galería sin hora de captura: se completa leyendo el archivo de la carpeta
const sinHora = new Set<string>();

/** Hora de captura del archivo (EXIF), en ISO; null si no la tiene. */
async function horaDe(f: File) {
  const d = horaDeCaptura(await f.slice(0, 256 * 1024).arrayBuffer());
  return d ? d.toISOString() : null;
}
type Tarea = { nombre: string; handle: FileHandle; intento: number; firma: string; reexportada: boolean };
const cola: Tarea[] = [];
let activos = 0;

/** Número de cámara: nombre sin extensión, en mayúsculas (igual que el script y la subida web). */
function numeroDeCamara(nombre: string) {
  return nombre
    .replace(/\.[^.]+$/, '')
    .replace(/\s*\(\d+\)$/, '')
    .trim()
    .toUpperCase();
}

const estado = (e: Omit<Extract<MensajeWorker, { tipo: 'estado' }>, 'tipo'>) =>
  ctx.postMessage({ tipo: 'estado', enGaleria: enGaleria.size, enCola: cola.length + activos, ...e });

async function* archivos(d: DirHandle, nivel = 0): AsyncGenerator<FileHandle> {
  for await (const h of d.values()) {
    if (h.name.startsWith('.')) continue;
    if (h.kind === 'file') {
      if (EXTENSIONES.test(h.name)) yield h;
    } else if (nivel < PROFUNDIDAD) {
      yield* archivos(h, nivel + 1);
    }
  }
}

/** Una pasada por la carpeta: encola lo nuevo (o reexportado) que ya terminó de escribirse. */
async function revisar() {
  if (!dir || !activo) return;
  const yo = vuelta;
  try {
    // Por número de cámara, el archivo más reciente («DSC_1 (1).jpg» pisa a «DSC_1.jpg»)
    const porNumero = new Map<string, { h: FileHandle; firma: string; size: number; t: number }>();
    for await (const h of archivos(dir)) {
      if (!activo || yo !== vuelta) return;
      const nombre = numeroDeCamara(h.name);
      if (!nombre || enCurso.has(nombre) || descartadas.has(nombre)) continue;
      const f = await h.getFile();
      const prev = porNumero.get(nombre);
      if (!prev || f.lastModified > prev.t) porNumero.set(nombre, { h, firma: `${f.size}:${f.lastModified}`, size: f.size, t: f.lastModified });
    }
    // Hora de captura de las que ya estaban subidas sin ella (se manda de a tandas, sin volver a subir la foto)
    const horas: Record<string, string> = {};
    for (const [nombre, { h }] of porNumero) {
      if (!sinHora.has(nombre) || !enGaleria.has(nombre)) continue;
      sinHora.delete(nombre);
      const hora = await horaDe(await h.getFile()).catch(() => null);
      if (hora) horas[nombre] = hora;
      if (Object.keys(horas).length >= 200) break;
    }
    if (Object.keys(horas).length) {
      fetch('/api/upload', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evento: slug, horas }),
      }).catch(() => {
        // sin señal: en la próxima vuelta se vuelve a intentar
        for (const n of Object.keys(horas)) sinHora.add(n);
      });
    }

    for (const [nombre, { h, firma, size }] of porNumero) {
      let reexportada = false;
      if (enGaleria.has(nombre)) {
        const antes = conocidas.get(nombre);
        // Foto subida antes de que existiera la firma: la de ahora queda como referencia
        if (!antes) conocidas.set(nombre, firma);
        if (!antes || antes === firma) continue;
        reexportada = true;
      }
      // Igual que en la revisión anterior = Lightroom ya terminó de exportarla
      if (size > 0 && vistas.get(nombre) === firma) {
        vistas.delete(nombre);
        enCurso.add(nombre);
        cola.push({ nombre, handle: h, intento: 0, firma, reexportada });
      } else {
        vistas.set(nombre, firma);
      }
    }
    siguiente();
    estado({ estado: 'vigilando' });
  } catch (e) {
    // Permiso retirado, carpeta movida o borrada
    activo = false;
    estado({ estado: 'error', msg: `No se puede leer la carpeta (${(e as Error).message}). Elegila de nuevo.` });
    return;
  }
  if (activo && yo === vuelta) timer = setTimeout(revisar, CADA_MS);
}

function siguiente() {
  while (activo && activos < CONCURRENCIA && cola.length) {
    const t = cola.shift()!;
    activos++;
    subir(t).finally(() => {
      activos--;
      siguiente();
      estado({ estado: activo ? 'vigilando' : 'detenido' });
    });
  }
}

function lienzo(bmp: ImageBitmap, lado: number) {
  const s = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

async function preparar(file: File) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const web = lienzo(bmp, LADO_WEB);
  const mini = lienzo(bmp, LADO_MINI);
  bmp.close();
  const px = new OffscreenCanvas(1, 1);
  const pg = px.getContext('2d')!;
  pg.drawImage(mini, 0, 0, 1, 1);
  const [r, g, b] = pg.getImageData(0, 0, 1, 1).data;
  const color = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  const webBlob = await web.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  let miniBlob = await mini.convertToBlob({ type: 'image/webp', quality: 0.74 });
  if (miniBlob.type !== 'image/webp') miniBlob = await mini.convertToBlob({ type: 'image/jpeg', quality: 0.78 });
  return { webBlob, miniBlob, w: web.width, h: web.height, color };
}

async function subir(t: Tarea) {
  ctx.postMessage({ tipo: 'foto', nombre: t.nombre, estado: 'subiendo' });
  let p: Awaited<ReturnType<typeof preparar>>;
  let tomada: string | null = null;
  try {
    const archivo = await t.handle.getFile();
    tomada = await horaDe(archivo).catch(() => null);
    p = await preparar(archivo);
  } catch {
    enCurso.delete(t.nombre);
    descartadas.add(t.nombre);
    ctx.postMessage({ tipo: 'foto', nombre: t.nombre, estado: 'error', msg: 'no se pudo abrir (¿está dañada?)' });
    return;
  }
  const form = new FormData();
  form.set('evento', slug);
  form.set('name', t.nombre);
  form.set('w', String(p.w));
  form.set('h', String(p.h));
  form.set('color', p.color);
  form.set('fuente', t.firma);
  if (tomada) form.set('tomada', tomada);
  if (t.reexportada) form.set('reexportada', '1');
  form.set('web', p.webBlob, `${t.nombre}.jpg`);
  form.set('thumb', p.miniBlob, `${t.nombre}_t.${p.miniBlob.type === 'image/webp' ? 'webp' : 'jpg'}`);

  try {
    const res = await fetch('/api/upload', { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      // Se cerró la sesión: no tiene sentido seguir intentando
      enCurso.delete(t.nombre);
      activo = false;
      estado({ estado: 'error', msg: 'Se cerró tu sesión. Volvé a ingresar y retomá la carpeta.' });
      return;
    }
    if (!res.ok) throw new Error(data.error || `error ${res.status}`);
    enCurso.delete(t.nombre);
    enGaleria.add(t.nombre);
    conocidas.set(t.nombre, t.firma);
    ctx.postMessage({ tipo: 'foto', nombre: t.nombre, estado: data.pendiente ? 'pendiente' : data.dup ? 'repetida' : 'ok' });
  } catch (e) {
    // Sin señal o error del servidor: reintenta con espera creciente, como el script
    t.intento++;
    if (t.intento > 8 || !activo) {
      enCurso.delete(t.nombre);
      descartadas.add(t.nombre);
      ctx.postMessage({ tipo: 'foto', nombre: t.nombre, estado: 'error', msg: (e as Error).message || 'no se pudo subir' });
      return;
    }
    ctx.postMessage({ tipo: 'foto', nombre: t.nombre, estado: 'subiendo', msg: `reintento ${t.intento}` });
    const yo = vuelta;
    setTimeout(() => {
      if (!activo || yo !== vuelta) return void enCurso.delete(t.nombre);
      cola.push(t);
      siguiente();
    }, Math.min(60, 2 ** t.intento) * 1000);
  }
}

async function empezar(nuevoDir: DirHandle, nuevoSlug: string) {
  clearTimeout(timer);
  vuelta++;
  dir = nuevoDir;
  slug = nuevoSlug;
  activo = true;
  cola.length = 0;
  vistas.clear();
  descartadas.clear();
  // Si alguna seguía subiendo de antes, el servidor la marca como repetida: no se duplica
  enCurso.clear();
  estado({ estado: 'conectando' });
  try {
    // Las que ya están en la galería no se vuelven a subir
    const res = await fetch(`/api/upload?evento=${encodeURIComponent(slug)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(res.status === 401 ? 'Se cerró tu sesión. Volvé a ingresar.' : data.error || `error ${res.status}`);
    enGaleria.clear();
    conocidas.clear();
    for (const n of data.names as string[]) enGaleria.add(n);
    for (const [n, f] of Object.entries((data.fuentes ?? {}) as Record<string, string>)) conocidas.set(n, f);
    sinHora.clear();
    for (const n of (data.sinHora ?? []) as string[]) sinHora.add(n);
  } catch (e) {
    activo = false;
    estado({ estado: 'error', msg: (e as Error).message || 'No me pude conectar a la galería.' });
    return;
  }
  revisar();
}

ctx.onmessage = (e: MessageEvent) => {
  const m = e.data as { tipo: 'empezar'; dir: DirHandle; slug: string } | { tipo: 'parar' };
  if (m.tipo === 'empezar') empezar(m.dir, m.slug);
  else {
    activo = false;
    vuelta++;
    clearTimeout(timer);
    for (const t of cola) enCurso.delete(t.nombre);
    cola.length = 0;
    estado({ estado: 'detenido' });
  }
};
