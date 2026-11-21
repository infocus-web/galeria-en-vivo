'use server';

import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { revalidatePath } from 'next/cache';
import { requireFotografo } from '@/lib/acceso';
import { BUCKET, db } from '@/lib/server';
import { esCategoria } from '@/lib/portfolio';

export type EstadoBio = { error?: string; ok?: boolean } | null;

const MAX_MB = 4;

/** Sube una foto al portfolio: guarda una versión grande (2400 px) y una miniatura (900 px), sin tocar el original. */
export async function subirFotoPortfolio(f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const yo = await requireFotografo();
  const archivo = f.get('foto');
  const categoria = String(f.get('categoria') ?? '');
  if (!esCategoria(categoria)) return { error: 'Elegí una categoría.' };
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
