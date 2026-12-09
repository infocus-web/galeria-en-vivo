import 'server-only';
import { cache } from 'react';
import { db, publicUrl } from '@/lib/server';
import { supabaseSesion } from '@/lib/supabase/server';
import { licenciaVigente } from '@/lib/editor-venta';

/**
 * Comunidad de After RAW (afterraw.app/comunidad). Las fotos del antes/después van al bucket público
 * (carpeta comunidad/), los perfiles (.afterraw) al bucket privado `editor` y se bajan con un enlace firmado.
 */
export const BUCKET_PERFILES = 'editor';
export const MAX_PERFIL = 40 * 1024 * 1024;
export const MAX_FOTO = 12 * 1024 * 1024;

export type Post = {
  id: string;
  user_id: string;
  autor: string;
  tipo: 'perfil' | 'antes_despues';
  titulo: string;
  texto: string | null;
  antes_path: string | null;
  despues_path: string | null;
  perfil_path: string | null;
  perfil_fotos: number | null;
  perfil_bytes: number | null;
  estado: 'pendiente' | 'aprobado' | 'rechazado';
  megusta: number;
  descargas: number;
  creado: string;
};
export type Comentario = { id: number; post_id: string; user_id: string; autor: string; texto: string; estado: string; creado: string };

export const POST_FIELDS = 'id,user_id,autor,tipo,titulo,texto,antes_path,despues_path,perfil_path,perfil_fotos,perfil_bytes,estado,megusta,descargas,creado';

export const foto = (path: string | null) => (path ? publicUrl(path) : null);

/** Quién está conectado en la web de After RAW y si su licencia está vigente (para publicar, comentar y descargar). */
export const miembroActual = cache(async () => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  const {
    data: { user },
  } = await (await supabaseSesion()).auth.getUser();
  if (!user) return null;
  const lic = await licenciaVigente(user.id);
  const nombre = String(user.user_metadata?.nombre_comunidad || user.user_metadata?.nombre || '').trim();
  return { id: user.id, email: user.email ?? '', nombre: nombre || (user.email ?? '').split('@')[0], vigente: !!lic?.ok, tieneLicencia: !!lic };
});

export const fechaCorta = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });

export const tamano = (b: number | null) => (b ? (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`) : '');

/** Publicación aprobada (o propia, o cualquiera para un admin, para que el autor vea la suya mientras espera). */
export async function postVisible(id: string, userId: string | null, admin = false) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await db().from('comunidad_posts').select(POST_FIELDS).eq('id', id).maybeSingle();
  const p = data as Post | null;
  if (!p) return null;
  if (admin || p.estado === 'aprobado' || (userId && p.user_id === userId)) return p;
  return null;
}

/** Dirección de la comunidad: afterraw.app/comunidad, o /f/<slug>/editor/comunidad en la plataforma. */
export const rutaComunidad = (base: string) => (base ? `${base}/editor/comunidad` : '/comunidad');
