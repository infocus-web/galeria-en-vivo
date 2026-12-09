'use server';

import { randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { BUCKET, db } from '@/lib/server';
import { esAdmin } from '@/lib/acceso';
import { supabaseSesion } from '@/lib/supabase/server';
import { licenciaVigente } from '@/lib/editor-venta';
import { BUCKET_PERFILES, MAX_FOTO, MAX_PERFIL, miembroActual } from '@/lib/comunidad';
import { AVISOS, SITIO, emailAfterRaw, enviarAfterRaw } from '@/lib/editor-email';

export type Estado = { error?: string; ok?: string; ir?: string } | null;

/** Prefijo de las direcciones: '' en afterraw.app, '/f/<slug>' en la plataforma. */
const baseDe = (f: FormData) => {
  const b = String(f.get('base') ?? '');
  return /^(\/f\/[a-z0-9-]+)?$/.test(b) ? b : '';
};
const rutaComunidad = (base: string) => (base ? `${base}/editor/comunidad` : '/comunidad');
const carpeta = (uid: string, id: string) => `comunidad/${uid}/${id}`;
const limpiar = (v: FormDataEntryValue | null, max: number) => String(v ?? '').replace(/\s+\n/g, '\n').trim().slice(0, max);

/* ───────────── Ingreso (misma cuenta que en Lightroom) ───────────── */

export async function entrarComunidad(_: Estado, f: FormData): Promise<Estado> {
  const email = String(f.get('email') ?? '').trim().toLowerCase();
  const password = String(f.get('password') ?? '');
  if (!email || !password) return { error: 'Completá el correo y la contraseña.' };
  const sb = await supabaseSesion();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: 'El correo o la contraseña no coinciden.' };
  if (!(await licenciaVigente(data.user.id))) {
    await sb.auth.signOut();
    return { error: 'Esa cuenta todavía no tiene After RAW. Probalo gratis y después volvé a entrar.' };
  }
  const volver = String(f.get('volver') ?? '');
  redirect(volver.startsWith('/') && !volver.startsWith('//') ? volver : rutaComunidad(baseDe(f)));
}

export async function salirComunidad(f: FormData) {
  await (await supabaseSesion()).auth.signOut();
  redirect(rutaComunidad(baseDe(f)));
}

/* ───────────── Publicar ───────────── */

export type Subida = { path: string; token: string; bucket: string };
export type Preparada = { error?: string; id?: string; subidas?: Partial<Record<'antes' | 'despues' | 'perfil', Subida>> };

/**
 * Primer paso para publicar: da permiso para subir los archivos directo al almacenamiento
 * (así no pasan por la web y pueden pesar más). La publicación se crea después, en `publicar`.
 */
export async function prepararPublicacion(pide: { fotos: boolean; perfilBytes: number | null }): Promise<Preparada> {
  const yo = await miembroActual();
  if (!yo?.vigente) return { error: 'Para publicar necesitás After RAW activo. Entrá con tu cuenta.' };
  if (pide.perfilBytes !== null && (pide.perfilBytes <= 0 || pide.perfilBytes > MAX_PERFIL)) return { error: 'El perfil pesa demasiado (máximo 40 MB).' };

  const sb = db();
  const ayer = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await sb.from('comunidad_posts').select('id', { count: 'exact', head: true }).eq('user_id', yo.id).gte('creado', ayer);
  if ((count ?? 0) >= 10) return { error: 'Ya publicaste mucho hoy. Probá de nuevo mañana.' };

  const id = randomUUID();
  const dir = carpeta(yo.id, id);
  const subidas: Preparada['subidas'] = {};
  const firmar = async (bucket: string, path: string) => {
    const { data, error } = await sb.storage.from(bucket).createSignedUploadUrl(path);
    if (error || !data) throw error ?? new Error('sin url');
    return { path, token: data.token, bucket };
  };
  try {
    if (pide.fotos) {
      subidas.antes = await firmar(BUCKET, `${dir}/antes.jpg`);
      subidas.despues = await firmar(BUCKET, `${dir}/despues.jpg`);
    }
    if (pide.perfilBytes !== null) subidas.perfil = await firmar(BUCKET_PERFILES, `${dir}/perfil.afterraw`);
  } catch (e) {
    console.error('comunidad preparar', e);
    return { error: 'No se pudo preparar la subida. Probá de nuevo en un rato.' };
  }
  return { id, subidas };
}

/** Tamaño de lo que se subió a la carpeta de la publicación (null si falta). */
async function subidos(bucket: string, dir: string) {
  const { data } = await db().storage.from(bucket).list(dir, { limit: 10 });
  return new Map((data ?? []).map((o) => [o.name, Number(o.metadata?.size ?? 0)]));
}

/** Revisa que el archivo sea un perfil de After RAW (JSON comprimido con gzip) y devuelve de cuántas fotos aprendió. */
async function leerPerfil(path: string): Promise<{ fotos: number | null } | null> {
  const { data, error } = await db().storage.from(BUCKET_PERFILES).download(path);
  if (error || !data) return null;
  try {
    const crudo = Buffer.from(await data.arrayBuffer());
    const texto = crudo[0] === 0x1f && crudo[1] === 0x8b ? gunzipSync(crudo, { maxOutputLength: 400 * 1024 * 1024 }).toString('utf8') : crudo.toString('utf8');
    const j = JSON.parse(texto);
    if (j?.formato !== 'after-raw-perfil') return null;
    const fotos = Number(j.fotos ?? (Array.isArray(j.ejemplos) ? j.ejemplos.length : NaN));
    return { fotos: Number.isFinite(fotos) ? fotos : null };
  } catch {
    return null;
  }
}

export async function publicar(_: Estado, f: FormData): Promise<Estado> {
  const yo = await miembroActual();
  if (!yo?.vigente) return { error: 'Para publicar necesitás After RAW activo. Entrá con tu cuenta.' };
  const id = String(f.get('id') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: 'Algo salió mal. Recargá la página y probá de nuevo.' };
  const tipo = f.get('tipo') === 'perfil' ? 'perfil' : 'antes_despues';
  const titulo = limpiar(f.get('titulo'), 90);
  const texto = limpiar(f.get('texto'), 3000);
  const autor = limpiar(f.get('autor'), 60);
  if (autor.length < 2) return { error: 'Poné cómo querés que aparezca tu nombre.' };
  if (titulo.length < 3) return { error: 'Poné un título.' };

  const dir = carpeta(yo.id, id);
  const fotos = await subidos(BUCKET, dir);
  const conFotos = fotos.has('antes.jpg') && fotos.has('despues.jpg');
  if ([...fotos.values()].some((b) => b > MAX_FOTO)) return { error: 'Alguna foto pesa demasiado.' };
  if (tipo === 'antes_despues' && !conFotos) return { error: 'Faltan las fotos del antes y el después.' };

  let perfil: { fotos: number | null; bytes: number } | null = null;
  if (tipo === 'perfil') {
    const bytes = (await subidos(BUCKET_PERFILES, dir)).get('perfil.afterraw');
    if (!bytes) return { error: 'Falta el archivo del perfil.' };
    const leido = await leerPerfil(`${dir}/perfil.afterraw`);
    if (!leido) {
      await db().storage.from(BUCKET_PERFILES).remove([`${dir}/perfil.afterraw`]);
      return { error: 'Ese archivo no parece un perfil de After RAW. Exportalo desde Lightroom con «Exportar perfil…».' };
    }
    perfil = { fotos: leido.fotos, bytes };
  }

  const sb = db();
  const { error } = await sb.from('comunidad_posts').insert({
    id,
    user_id: yo.id,
    autor,
    tipo,
    titulo,
    texto: texto || null,
    antes_path: conFotos ? `${dir}/antes.jpg` : null,
    despues_path: conFotos ? `${dir}/despues.jpg` : null,
    perfil_path: perfil ? `${dir}/perfil.afterraw` : null,
    perfil_fotos: perfil?.fotos ?? null,
    perfil_bytes: perfil?.bytes ?? null,
  });
  if (error) {
    console.error('comunidad publicar', error);
    return { error: 'No se pudo publicar. Probá de nuevo en un rato.' };
  }
  // Recordar el nombre para la próxima
  if (autor !== yo.nombre) {
    const { data: u } = await sb.auth.admin.getUserById(yo.id);
    await sb.auth.admin.updateUserById(yo.id, { user_metadata: { ...(u.user?.user_metadata ?? {}), nombre_comunidad: autor } });
  }
  try {
    const que = tipo === 'perfil' ? 'un perfil' : 'un antes y después';
    await enviarAfterRaw(
      AVISOS(),
      `Comunidad: ${autor} publicó ${que}`,
      emailAfterRaw({ kicker: 'Para aprobar', titulo, texto: `${autor} (${yo.email}) publicó ${que} en la comunidad. No se ve hasta que lo apruebes.${texto ? `\n\n${texto}` : ''}`, boton: 'Revisar en el admin', link: `${SITIO}/admin#comunidad`, pie: 'Si respondés este email, le contestás directo a quien lo publicó.' }),
      `${autor} (${yo.email}) publicó ${que}: «${titulo}». Aprobalo o rechazalo en ${SITIO}/admin#comunidad`,
      yo.email,
    );
  } catch (e) {
    console.error('aviso comunidad', e);
  }
  revalidatePath('/', 'layout');
  return { ok: 'Publicado', ir: `${rutaComunidad(baseDe(f))}/${id}?enviado=1` };
}

/* ───────────── Me gusta y comentarios ───────────── */

export async function meGusta(f: FormData) {
  const yo = await miembroActual();
  const id = String(f.get('id') ?? '');
  if (!yo?.tieneLicencia || !/^[0-9a-f-]{36}$/.test(id)) return;
  const sb = db();
  const { data: p } = await sb.from('comunidad_posts').select('estado').eq('id', id).maybeSingle();
  if (p?.estado !== 'aprobado') return;
  if (f.get('quitar') === '1') await sb.from('comunidad_megusta').delete().eq('post_id', id).eq('user_id', yo.id);
  else await sb.from('comunidad_megusta').upsert({ post_id: id, user_id: yo.id }, { ignoreDuplicates: true });
  await sb.rpc('comunidad_contar_megusta', { p: id });
  revalidatePath('/', 'layout');
}

export async function comentar(_: Estado, f: FormData): Promise<Estado> {
  const yo = await miembroActual();
  if (!yo?.vigente) return { error: 'Para comentar necesitás After RAW activo. Entrá con tu cuenta.' };
  const id = String(f.get('id') ?? '');
  const texto = limpiar(f.get('texto'), 1500);
  if (texto.length < 2) return { error: 'Escribí tu comentario.' };
  const sb = db();
  const { data: p } = await sb.from('comunidad_posts').select('estado,titulo').eq('id', id).maybeSingle();
  if (p?.estado !== 'aprobado') return { error: 'Esa publicación ya no está.' };
  const haceUnaHora = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await sb.from('comunidad_comentarios').select('id', { count: 'exact', head: true }).eq('user_id', yo.id).gte('creado', haceUnaHora);
  if ((count ?? 0) >= 15) return { error: 'Comentaste mucho en la última hora. Probá más tarde.' };
  const { error } = await sb.from('comunidad_comentarios').insert({ post_id: id, user_id: yo.id, autor: yo.nombre.slice(0, 60).padEnd(2, '.'), texto });
  if (error) {
    console.error('comunidad comentar', error);
    return { error: 'No se pudo enviar. Probá de nuevo.' };
  }
  try {
    await enviarAfterRaw(
      AVISOS(),
      `Comunidad: comentario de ${yo.nombre}`,
      emailAfterRaw({ kicker: 'Comentario para aprobar', titulo: `En «${p.titulo}»`, texto: `${yo.nombre} (${yo.email}): ${texto}`, boton: 'Revisar en el admin', link: `${SITIO}/admin#comunidad`, pie: 'No se ve hasta que lo apruebes.' }),
      `${yo.nombre} (${yo.email}) comentó en «${p.titulo}»: ${texto}\n\nAprobalo en ${SITIO}/admin#comunidad`,
      yo.email,
    );
  } catch (e) {
    console.error('aviso comentario', e);
  }
  return { ok: '¡Gracias! Tu comentario aparece apenas lo aprobemos.' };
}

/* ───────────── Moderación (admin) ───────────── */

export async function moderarPost(f: FormData) {
  if (!(await esAdmin())) return;
  const id = String(f.get('id') ?? '');
  const accion = String(f.get('accion') ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const sb = db();
  const { data: p } = await sb.from('comunidad_posts').select('user_id,titulo,estado,antes_path,despues_path,perfil_path').eq('id', id).maybeSingle();
  if (!p) return;
  if (accion === 'borrar') {
    await sb.storage.from(BUCKET).remove([p.antes_path, p.despues_path].filter(Boolean) as string[]);
    if (p.perfil_path) await sb.storage.from(BUCKET_PERFILES).remove([p.perfil_path]);
    await sb.from('comunidad_posts').delete().eq('id', id);
  } else if (accion === 'aprobado' || accion === 'rechazado') {
    await sb.from('comunidad_posts').update({ estado: accion }).eq('id', id);
    if (accion === 'aprobado' && p.estado === 'pendiente') {
      try {
        const { data: u } = await sb.auth.admin.getUserById(p.user_id);
        if (u.user?.email)
          await enviarAfterRaw(
            u.user.email,
            'Tu publicación ya está en la comunidad',
            emailAfterRaw({ kicker: 'Comunidad After RAW', titulo: p.titulo, texto: 'Ya la aprobamos: ahora la ve toda la comunidad. ¡Gracias por compartir!', boton: 'Verla', link: `${SITIO}/comunidad/${id}`, pie: 'Recibiste este email porque publicaste en la comunidad de After RAW.' }),
            `Tu publicación «${p.titulo}» ya está en la comunidad: ${SITIO}/comunidad/${id}`,
          );
      } catch (e) {
        console.error('aviso aprobado', e);
      }
    }
  }
  revalidatePath('/', 'layout');
}

export async function moderarComentario(f: FormData) {
  if (!(await esAdmin())) return;
  const id = Number(f.get('id'));
  const accion = String(f.get('accion') ?? '');
  if (!Number.isInteger(id)) return;
  const sb = db();
  if (accion === 'borrar') await sb.from('comunidad_comentarios').delete().eq('id', id);
  else if (accion === 'aprobado' || accion === 'rechazado') await sb.from('comunidad_comentarios').update({ estado: accion }).eq('id', id);
  revalidatePath('/', 'layout');
}
