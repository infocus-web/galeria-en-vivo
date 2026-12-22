import 'server-only';
import { createClient } from '@supabase/supabase-js';

export const BUCKET = 'galeria-vivo';
/** Bucket privado con las fotos limpias de los eventos en venta (solo el servidor accede). */
export const BUCKET_VENTAS = 'galeria-ventas';

/** Borra los archivos de unas fotos: las versiones públicas y, si las tiene, la limpia del bucket privado. */
export async function borrarArchivos(fotos: { thumb_path: string; web_path: string; hd_path?: string | null; hd_drive_id?: string | null }[]) {
  if (!fotos.length) return;
  await db().storage.from(BUCKET).remove(fotos.flatMap((p) => [p.thumb_path, p.web_path]));
  // Copias nítidas de la lupa (eventos en venta; si no hay, no pasa nada)
  await db().storage.from(BUCKET_VENTAS).remove(fotos.map((p) => `lupa/${p.web_path}`));
  // La HD puede estar en Drive (va a la papelera) o en el bucket privado
  const { borrarHD } = await import('@/lib/hd');
  await borrarHD(fotos);
}

export type TipoLupa = 'nitida' | 'aumento' | 'no';

export type EventRow = {
  id: string;
  slug: string;
  name: string;
  subtitle: string | null;
  logo_path: string | null;
  cover_path: string | null;
  theme: 'oscuro' | 'claro' | 'celeste';
  client_user?: string | null;
  print_sizes?: string | null;
  sort_order?: 'asc' | 'desc' | 'manual';
  print_sent_at?: string | null;
  allow_download: boolean;
  allow_share: boolean;
  active: boolean;
  created_at: string;
  expires_at?: string | null;
  grace_days?: number;
  price_month?: number;
  price_year?: number;
  client_email?: string | null;
  reminders_sent?: string[];
  archived_at?: string | null;
  fotografo_id?: string | null;
  /** 'ver' solo mirar · 'libre' descarga libre · 'venta' se compran */
  modo?: 'ver' | 'libre' | 'venta';
  /** Lupa del visor en venta: 'nitida' (zona sin marca, como Retrato Escolar) · 'aumento' · 'no' */
  lupa?: TipoLupa;
  /** Difuminado de la muestra en venta (2 a 12, ver lib/suavizado.ts) */
  suavizado?: number;
  /** Copias impresas: mínimo por pedido y formas de entrega */
  copias_minimo?: number | null;
  copias_retiro?: boolean;
  copias_retiro_lugar?: string | null;
  copias_envio?: number | null;
};

export type Precio = { id: string; tipo: 'foto' | 'paquete' | 'todas' | 'copia'; cantidad: number | null; tamano: string | null; precio: number };

export async function getPrecios(eventId: string) {
  const { data } = await db().from('gv_precios').select('id,tipo,cantidad,tamano,precio').eq('event_id', eventId);
  const orden = { foto: 0, paquete: 1, todas: 2, copia: 3 } as const;
  return ((data ?? []) as Precio[]).sort((a, b) => orden[a.tipo] - orden[b.tipo] || (a.cantidad ?? 0) - (b.cantidad ?? 0));
}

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
  hd_path?: string | null;
  hd_drive_id?: string | null;
  con_marca?: boolean;
  print_size?: string | null;
  print_qty?: number;
  /** Hora en que se sacó la foto (EXIF); null si el archivo no la tenía */
  tomada_at?: string | null;
  /** Orden manual (arrastrar y soltar); null = sin posición, va al final */
  posicion?: number | null;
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
  'id,event_id,thumb_path,web_path,width,height,color,original_name,hidden,to_print,print_size,print_qty,tomada_at,posicion,created_at';

export async function getEventBySlug(slug: string) {
  const { data } = await db().from('gv_events').select('*').eq('slug', slug).maybeSingle();
  return (data as EventRow | null) ?? null;
}

/** Texto de la marca de agua: el nombre del estudio dueño del evento (o el del evento si no tiene). */
export async function textoMarca(fotografoId: string | null | undefined, evento: string) {
  if (!fotografoId) return evento;
  const { data } = await db().from('fotografos').select('nombre').eq('id', fotografoId).maybeSingle();
  return (data?.nombre as string | undefined) || evento;
}

export async function getEventById(id: string) {
  const { data } = await db().from('gv_events').select('*').eq('id', id).maybeSingle();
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
export function toClient(p: PhotoRow): {
  id: string;
  thumb: string;
  web: string;
  w: number;
  h: number;
  color: string;
  name: string;
  at: string;
  tomada: string | null;
  pos?: number;
} {
  return {
    id: p.id,
    thumb: publicUrl(p.thumb_path),
    web: publicUrl(p.web_path),
    w: p.width,
    h: p.height,
    color: p.color || '#222',
    name: p.original_name,
    at: p.created_at,
    /** Hora de captura (orden «de la primera a la última»); si falta se usa la de subida */
    tomada: p.tomada_at ?? null,
    /** Posición en el orden manual (sin posición = al final) */
    pos: (p.posicion ?? undefined) as number | undefined,
  };
}
export type ClientPhoto = ReturnType<typeof toClient>;

/** Aviso en tiempo real a los invitados conectados (Supabase Realtime Broadcast). */
export async function broadcast(eventId: string, event: 'foto' | 'borrada' | 'reemplazada' | 'evento', payload: unknown) {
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

export const DEFAULT_PRINT_SIZES = ['10x15', '13x18', '15x21', '20x30'];

export function printSizesOf(ev: { print_sizes?: string | null }) {
  const list = (ev.print_sizes || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length ? list : DEFAULT_PRINT_SIZES;
}

export type PrintItem = { id: string; name: string; thumb: string; size: string; qty: number };

/** Pedido de impresión del cliente: fotos marcadas, con tamaño y cantidad. */
export async function getPrintOrder(eventId: string, sizes: string[]) {
  const { data } = await db()
    .from('gv_photos')
    .select('id,original_name,thumb_path,print_size,print_qty')
    .eq('event_id', eventId)
    .eq('to_print', true)
    .order('original_name');
  const items: PrintItem[] = (data ?? []).map((r) => ({
    id: r.id as string,
    name: r.original_name as string,
    thumb: publicUrl(r.thumb_path as string),
    size: (r.print_size as string) || sizes[0],
    qty: (r.print_qty as number) || 1,
  }));
  const porTamano = new Map<string, number>();
  for (const i of items) porTamano.set(i.size, (porTamano.get(i.size) || 0) + i.qty);
  const copias = items.reduce((a, i) => a + i.qty, 0);
  return { items, porTamano: [...porTamano.entries()], copias };
}

export type PrintOrder = {
  id: string;
  number: number;
  items: { id: string; name: string; thumb: string; size: string; qty: number }[];
  total_photos: number;
  total_copies: number;
  status: 'pendiente' | 'impreso';
  created_at: string;
};

export async function getPrintOrders(eventId: string) {
  const { data } = await db()
    .from('gv_print_orders')
    .select('*')
    .eq('event_id', eventId)
    .order('number', { ascending: false });
  return (data ?? []) as PrintOrder[];
}

export function sizeSummary(items: { size: string; qty: number }[]) {
  const m = new Map<string, number>();
  for (const i of items) m.set(i.size, (m.get(i.size) || 0) + i.qty);
  return [...m.entries()].map(([s, n]) => `${n} × ${s}`).join(' · ');
}

export function fechaAR(iso: string) {
  return new Date(iso).toLocaleString('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
}
