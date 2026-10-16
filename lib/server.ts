import 'server-only';
import { createClient } from '@supabase/supabase-js';

export const BUCKET = 'galeria-vivo';

export type EventRow = {
  id: string;
  slug: string;
  name: string;
  subtitle: string | null;
  logo_path: string | null;
  cover_path: string | null;
  theme: 'oscuro' | 'claro' | 'celeste';
  client_user?: string | null;
  allow_download: boolean;
  allow_share: boolean;
  active: boolean;
  created_at: string;
};

export type PhotoRow = {
  id: string;
  event_id: string;
  thumb_path: string;
  web_path: string;
  width: number;
  height: number;
  color: string | null;
  original_name: string;
  hidden?: boolean;
  to_print?: boolean;
  created_at: string;
};

/** Cliente con service role: solo se usa en el servidor, nunca llega al navegador. */
export function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false } });
}

export function publicUrl(path: string) {
  // Rutas propias del sitio (/portadas/...) o URLs completas se usan tal cual
  if (path.startsWith('/') || path.startsWith('http')) return path;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
}

export function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export const PHOTO_FIELDS =
  'id,event_id,thumb_path,web_path,width,height,color,original_name,hidden,to_print,created_at';

export async function getEventBySlug(slug: string) {
  const { data } = await db().from('gv_events').select('*').eq('slug', slug).maybeSingle();
  return (data as EventRow | null) ?? null;
}

/** Fotos más nuevas primero. `before` pagina hacia atrás, `after` trae solo las nuevas. */
export async function getPhotos(
  eventId: string,
  opts: { before?: string; after?: string; limit?: number; includeHidden?: boolean } = {}
) {
  let q = db()
    .from('gv_photos')
    .select(PHOTO_FIELDS)
    .eq('event_id', eventId)
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 60);
  // Las fotos ocultas por el cliente no llegan a los invitados
  if (!opts.includeHidden) q = q.eq('hidden', false);
  if (opts.before) q = q.lt('created_at', opts.before);
  if (opts.after) q = q.gt('created_at', opts.after);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as PhotoRow[];
}

export async function countPhotos(eventId: string) {
  const { count } = await db()
    .from('gv_photos')
    .select('id', { count: 'exact', head: true })
    .eq('event_id', eventId);
  return count ?? 0;
}

/** Foto lista para el navegador: URLs completas, sin rutas internas. */
export function toClient(p: PhotoRow) {
  return {
    id: p.id,
    thumb: publicUrl(p.thumb_path),
    web: publicUrl(p.web_path),
    w: p.width,
    h: p.height,
    color: p.color || '#222',
    name: p.original_name,
    at: p.created_at,
  };
}
export type ClientPhoto = ReturnType<typeof toClient>;

/** Aviso en tiempo real a los invitados conectados (Supabase Realtime Broadcast). */
export async function broadcast(eventId: string, event: 'foto' | 'borrada' | 'evento', payload: unknown) {
  try {
    await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
        Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        messages: [{ topic: `galeria-${eventId}`, event, payload, private: false }],
      }),
    });
  } catch {
    // Si falla, los invitados igual reciben los cambios por el chequeo periódico.
  }
}
