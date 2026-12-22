import 'server-only';
import { BUCKET, BUCKET_VENTAS, db } from '@/lib/server';
import { SUAVIZADO_BASE } from '@/lib/suavizado';

/**
 * Fotos con marca de agua cuya muestra no tiene el difuminado actual del evento.
 * Las que se subieron antes de que se pudiera elegir (sin «_b» en el nombre) cuentan como nivel 6.
 */
export function muestrasDesactualizadas(eventId: string, nivel: number, limite = 1) {
  let q = db()
    .from('gv_photos')
    .select('id,web_path,thumb_path,hd_path,hd_drive_id,hidden,original_name,color,created_at,tomada_at', { count: 'exact' })
    .eq('event_id', eventId)
    .eq('con_marca', true)
    .not('web_path', 'like', `%\\_b${nivel}.jpg`);
  if (nivel === SUAVIZADO_BASE) q = q.like('web_path', '%\\_b%.jpg');
  return q.order('created_at', { ascending: true }).limit(limite);
}

/** Borra versiones públicas viejas, salvo las que comparte otra foto (un evento duplicado usa los mismos archivos). */
export async function borrarMuestrasViejas(fotoId: string, rutas: string[]) {
  if (!rutas.length) return;
  const sb = db();
  const [w, t] = await Promise.all([
    sb.from('gv_photos').select('web_path').in('web_path', rutas).neq('id', fotoId),
    sb.from('gv_photos').select('thumb_path').in('thumb_path', rutas).neq('id', fotoId),
  ]);
  if (w.error || t.error) throw new Error((w.error || t.error)!.message);
  const enUso = new Set([...(w.data ?? []).map((r) => r.web_path as string), ...(t.data ?? []).map((r) => r.thumb_path as string)]);
  const borrar = rutas.filter((x) => !enUso.has(x));
  if (!borrar.length) return;
  await sb.storage.from(BUCKET).remove(borrar);
  await sb.storage.from(BUCKET_VENTAS).remove(borrar.map((x) => `lupa/${x}`));
}
