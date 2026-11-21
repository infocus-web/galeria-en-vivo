'use server';

import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { revalidatePath } from 'next/cache';
import { requireFotografo } from '@/lib/acceso';
import { BUCKET, db } from '@/lib/server';
import { esCategoria, slugTrabajo, SERVICIOS_SUGERIDOS } from '@/lib/portfolio';

export type EstadoBio = { error?: string; ok?: boolean } | null;

const MAX_MB = 4;

/** Sube una foto al portfolio: guarda una versión grande (2400 px) y una miniatura (900 px), sin tocar el original. */
export async function subirFotoPortfolio(f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const yo = await requireFotografo();
  const archivo = f.get('foto');
  const categoria = String(f.get('categoria') ?? '');
  if (!esCategoria(categoria)) return { error: 'Elegí una categoría.' };
  const trabajoId = String(f.get('trabajo_id') ?? '') || null;
  if (trabajoId && !(await trabajoPropio(yo.id, trabajoId))) return { error: 'Ese trabajo no existe.' };
  if (!(archivo instanceof File) || archivo.size === 0) return { error: 'No llegó la foto.' };
  if (!/^image\/(jpeg|png|webp)$/.test(archivo.type)) return { error: `${archivo.name}: tiene que ser JPG, PNG o WEBP.` };
  if (archivo.size > MAX_MB * 1024 * 1024) return { error: `${archivo.name}: pesa más de ${MAX_MB} MB. Exportala a 4000 px y calidad 75 %.` };

  try {
    const buf = Buffer.from(await archivo.arrayBuffer());
    const base = sharp(buf, { failOn: 'none' }).rotate();
    const [web, thumb] = await Promise.all([
      base.clone().resize(2400, 2400, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toBuffer({ resolveWithObject: true }),
      base.clone().resize(900, 900, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(),
    ]);
    const id = randomUUID();
    const carpeta = `portfolio/${yo.id}`;
    const webPath = `${carpeta}/${id}.jpg`;
    const thumbPath = `${carpeta}/${id}-m.webp`;
    const st = db().storage.from(BUCKET);
    const opts = { cacheControl: '31536000', upsert: false };
    const [a, b] = await Promise.all([
      st.upload(webPath, web.data, { ...opts, contentType: 'image/jpeg' }),
      st.upload(thumbPath, thumb, { ...opts, contentType: 'image/webp' }),
    ]);
    if (a.error || b.error) {
      await st.remove([webPath, thumbPath]);
      return { error: `${archivo.name}: no se pudo guardar. Probá de nuevo.` };
    }
    const { error } = await db().from('gv_portfolio').insert({
      id,
      fotografo_id: yo.id,
      categoria,
      trabajo_id: trabajoId,
      web_path: webPath,
      thumb_path: thumbPath,
      width: web.info.width,
      height: web.info.height,
      posicion: Math.floor(Date.now() / 1000),
    });
    if (error) {
      await st.remove([webPath, thumbPath]);
      return { error: `${archivo.name}: no se pudo guardar. Probá de nuevo.` };
    }
  } catch {
    return { error: `${archivo.name}: no se pudo leer la imagen.` };
  }
  revalidatePath('/panel/portfolio');
  revalidatePath(`/f/${yo.slug}`);
  return { ok: true };
}

export async function borrarFotoPortfolio(id: string) {
  const yo = await requireFotografo();
  const { data } = await db().from('gv_portfolio').select('web_path,thumb_path').eq('id', id).eq('fotografo_id', yo.id).maybeSingle();
  if (!data) return;
  await db().from('gv_portfolio').delete().eq('id', id).eq('fotografo_id', yo.id);
  await db().storage.from(BUCKET).remove([data.web_path as string, data.thumb_path as string]);
  revalidatePath('/panel/portfolio');
  revalidatePath(`/f/${yo.slug}`);
}

export async function moverFotoPortfolio(id: string, categoria: string) {
  const yo = await requireFotografo();
  if (!esCategoria(categoria)) return;
  await db().from('gv_portfolio').update({ categoria }).eq('id', id).eq('fotografo_id', yo.id);
  revalidatePath('/panel/portfolio');
  revalidatePath(`/f/${yo.slug}`);
}

/** Pasa la foto al principio de su categoría. */
export async function destacarFotoPortfolio(id: string) {
  const yo = await requireFotografo();
  await db().from('gv_portfolio').update({ posicion: Math.floor(Date.now() / 1000) }).eq('id', id).eq('fotografo_id', yo.id);
  revalidatePath('/panel/portfolio');
  revalidatePath(`/f/${yo.slug}`);
}

export async function guardarBio(_: EstadoBio, f: FormData): Promise<EstadoBio> {
  const yo = await requireFotografo();
  const bio = String(f.get('bio') ?? '').trim().slice(0, 1200);
  const { error } = await db()
    .from('gv_estudio_extra')
    .upsert({ fotografo_id: yo.id, bio: bio || null, actualizado_en: new Date().toISOString() }, { onConflict: 'fotografo_id' });
  if (error) return { error: 'No se pudo guardar. Probá de nuevo.' };
  revalidatePath('/panel/portfolio');
  revalidatePath(`/f/${yo.slug}`);
  return { ok: true };
}

// ───────── Trabajos (álbumes) ─────────

export type Estado = { error?: string; ok?: boolean } | null;
const t = (f: FormData, k: string, max = 300) => String(f.get(k) ?? '').trim().slice(0, max);
const refrescar = (slug: string) => {
  revalidatePath('/panel/portfolio', 'layout');
  revalidatePath(`/f/${slug}`, 'layout');
};

async function trabajoPropio(fotografoId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await db().from('gv_trabajos').select('id,categoria').eq('id', id).eq('fotografo_id', fotografoId).maybeSingle();
  return data as { id: string; categoria: string } | null;
}

/** Crea o edita un trabajo (si viene «id», edita). */
export async function guardarTrabajo(_: Estado, f: FormData): Promise<Estado> {
  const yo = await requireFotografo();
  const id = t(f, 'id', 36);
  const titulo = t(f, 'titulo', 100);
  const categoria = t(f, 'categoria');
  const fecha = t(f, 'fecha', 10);
  if (!titulo) return { error: 'Poné un título (ej.: «15 de Belén en Los Álamos»).' };
  if (!esCategoria(categoria)) return { error: 'Elegí una categoría.' };
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'La fecha no es válida.' };
  const datos = { titulo, categoria, lugar: t(f, 'lugar', 120) || null, fecha: fecha || null, descripcion: t(f, 'descripcion', 1500) || null };

  if (id) {
    if (!(await trabajoPropio(yo.id, id))) return { error: 'Ese trabajo no existe.' };
    const { error } = await db().from('gv_trabajos').update(datos).eq('id', id).eq('fotografo_id', yo.id);
    if (error) return { error: 'No se pudo guardar. Probá de nuevo.' };
    // Las fotos del trabajo pasan a su categoría
    await db().from('gv_portfolio').update({ categoria }).eq('trabajo_id', id).eq('fotografo_id', yo.id);
  } else {
    const base = slugTrabajo(titulo);
    let ok = false;
    for (let i = 0; i < 20 && !ok; i++) {
      const slug = i === 0 ? base : `${base}-${i + 1}`;
      const { error } = await db()
        .from('gv_trabajos')
        .insert({ ...datos, fotografo_id: yo.id, slug, posicion: Math.floor(Date.now() / 1000) });
      if (!error) ok = true;
      else if (error.code !== '23505') return { error: 'No se pudo crear. Probá de nuevo.' };
    }
    if (!ok) return { error: 'Ya tenés muchos trabajos con ese título: cambialo un poco.' };
  }
  refrescar(yo.slug);
  return { ok: true };
}

/** Borra el trabajo; sus fotos quedan en el portfolio, sueltas. */
export async function borrarTrabajo(id: string) {
  const yo = await requireFotografo();
  if (!(await trabajoPropio(yo.id, id))) return;
  await db().from('gv_trabajos').delete().eq('id', id).eq('fotografo_id', yo.id);
  refrescar(yo.slug);
}

export async function destacarTrabajo(id: string) {
  const yo = await requireFotografo();
  await db().from('gv_trabajos').update({ posicion: Math.floor(Date.now() / 1000) }).eq('id', id).eq('fotografo_id', yo.id);
  refrescar(yo.slug);
}

/** Pone una foto en un trabajo (o la saca, con trabajoId vacío). Toma la categoría del trabajo. */
export async function asignarTrabajo(fotoId: string, trabajoId: string) {
  const yo = await requireFotografo();
  if (!trabajoId) {
    await db().from('gv_portfolio').update({ trabajo_id: null }).eq('id', fotoId).eq('fotografo_id', yo.id);
  } else {
    const tr = await trabajoPropio(yo.id, trabajoId);
    if (!tr) return;
    await db().from('gv_portfolio').update({ trabajo_id: tr.id, categoria: tr.categoria }).eq('id', fotoId).eq('fotografo_id', yo.id);
  }
  refrescar(yo.slug);
}

// ───────── Servicios ─────────

export async function guardarServicio(_: Estado, f: FormData): Promise<Estado> {
  const yo = await requireFotografo();
  const id = t(f, 'id', 36);
  const titulo = t(f, 'titulo', 80);
  if (!titulo) return { error: 'Poné el nombre del servicio.' };
  const datos = { titulo, descripcion: t(f, 'descripcion', 600) || null, incluye: t(f, 'incluye', 1200) || null };
  const q = id
    ? db().from('gv_servicios').update(datos).eq('id', id).eq('fotografo_id', yo.id)
    : db().from('gv_servicios').insert({ ...datos, fotografo_id: yo.id, posicion: Math.floor(Date.now() / 1000) });
  const { error } = await q;
  if (error) return { error: 'No se pudo guardar. Probá de nuevo.' };
  refrescar(yo.slug);
  return { ok: true };
}

export async function borrarServicio(id: string) {
  const yo = await requireFotografo();
  await db().from('gv_servicios').delete().eq('id', id).eq('fotografo_id', yo.id);
  refrescar(yo.slug);
}

export async function cargarServiciosSugeridos() {
  const yo = await requireFotografo();
  const { count } = await db().from('gv_servicios').select('id', { count: 'exact', head: true }).eq('fotografo_id', yo.id);
  if (count) return;
  await db()
    .from('gv_servicios')
    .insert(SERVICIOS_SUGERIDOS.map((s, i) => ({ ...s, fotografo_id: yo.id, posicion: i })));
  refrescar(yo.slug);
}

// ───────── Opiniones ─────────

export async function guardarOpinion(_: Estado, f: FormData): Promise<Estado> {
  const yo = await requireFotografo();
  const id = t(f, 'id', 36);
  const nombre = t(f, 'nombre', 80);
  const texto = t(f, 'texto', 800);
  if (!nombre || !texto) return { error: 'Completá el nombre y lo que dijo el cliente.' };
  const datos = { nombre, texto, evento: t(f, 'evento', 120) || null };
  const q = id
    ? db().from('gv_opiniones').update(datos).eq('id', id).eq('fotografo_id', yo.id)
    : db().from('gv_opiniones').insert({ ...datos, fotografo_id: yo.id, posicion: Math.floor(Date.now() / 1000) });
  const { error } = await q;
  if (error) return { error: 'No se pudo guardar. Probá de nuevo.' };
  refrescar(yo.slug);
  return { ok: true };
}

export async function borrarOpinion(id: string) {
  const yo = await requireFotografo();
  await db().from('gv_opiniones').delete().eq('id', id).eq('fotografo_id', yo.id);
  refrescar(yo.slug);
}

// ───────── Consultas ─────────

export async function marcarConsulta(id: string, leida: boolean) {
  const yo = await requireFotografo();
  await db().from('gv_consultas').update({ leida }).eq('id', id).eq('fotografo_id', yo.id);
  revalidatePath('/panel', 'layout');
}

export async function borrarConsulta(id: string) {
  const yo = await requireFotografo();
  await db().from('gv_consultas').delete().eq('id', id).eq('fotografo_id', yo.id);
  revalidatePath('/panel', 'layout');
}
