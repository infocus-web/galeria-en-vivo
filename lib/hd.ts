import 'server-only';
import { bajarDeDrive, driveListo, papelera, subirADrive } from '@/lib/drive';
import { BUCKET_VENTAS, db } from '@/lib/server';

/**
 * Fotos HD (limpias) de los eventos en venta. Van al Google Drive de la plataforma;
 * si Drive no está conectado, quedan en el bucket privado de Supabase como antes.
 * Todo lo que guarda, entrega o borra HD pasa por acá.
 */

export type FotoHD = { hd_path?: string | null; hd_drive_id?: string | null };

/** Filtro de Supabase para «fotos que tienen HD» (en Drive o en el bucket). */
export const FILTRO_HD = 'hd_path.not.is.null,hd_drive_id.not.is.null';
export const CAMPOS_HD = 'hd_path,hd_drive_id';
export const tieneHD = (f: FotoHD) => !!(f.hd_path || f.hd_drive_id);

/** Guarda la HD de una foto nueva. Devuelve dónde quedó. */
export async function guardarHD(ev: { id: string; name: string; slug: string }, id: string, datos: Buffer) {
  if (await driveListo()) {
    try {
      return { hd_path: null, hd_drive_id: await subirADrive(ev, `${id}.jpg`, datos) };
    } catch (e) {
      console.error('HD a Drive falló, se guarda en Supabase', id, e);
    }
  }
  const hd_path = `${ev.id}/${id}.jpg`;
  const { error } = await db().storage.from(BUCKET_VENTAS).upload(hd_path, datos, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
  if (error) throw new Error(error.message);
  return { hd_path, hd_drive_id: null };
}

/** Contenido de la HD (para armar ZIPs). */
export async function leerHD(f: FotoHD): Promise<Uint8Array | null> {
  try {
    if (f.hd_drive_id) {
      const r = await bajarDeDrive(f.hd_drive_id);
      return r ? new Uint8Array(await r.arrayBuffer()) : null;
    }
    if (f.hd_path) {
      const { data } = await db().storage.from(BUCKET_VENTAS).download(f.hd_path);
      return data ? new Uint8Array(await data.arrayBuffer()) : null;
    }
  } catch (e) {
    console.error('leerHD', e);
  }
  return null;
}

/** Respuesta HTTP que descarga la HD con un nombre de archivo lindo (sin juntar todo en memoria si viene de Drive). */
export async function descargaHD(f: FotoHD, nombre: string) {
  const archivo = `${nombre.replace(/\.[^.]+$/, '').replace(/[^\w\s.-]/g, '_') || 'foto'}.jpg`;
  const cabeceras = {
    'Content-Type': 'image/jpeg',
    'Content-Disposition': `attachment; filename="${archivo}"`,
    'Cache-Control': 'private, max-age=3600',
  };
  if (f.hd_drive_id) {
    const r = await bajarDeDrive(f.hd_drive_id).catch(() => null);
    if (!r?.body) return new Response('No se pudo leer la foto', { status: 502 });
    return new Response(r.body, { headers: cabeceras });
  }
  const datos = await leerHD(f);
  if (!datos) return new Response('No se pudo leer la foto', { status: 502 });
  return new Response(Buffer.from(datos), { headers: cabeceras });
}

/** Borra las HD de unas fotos: las de Drive van a la papelera (recuperables), las del bucket se borran. */
export async function borrarHD(fotos: FotoHD[]) {
  const enBucket = fotos.map((p) => p.hd_path).filter((x): x is string => !!x);
  if (enBucket.length) await db().storage.from(BUCKET_VENTAS).remove(enBucket);
  const enDrive = fotos.map((p) => p.hd_drive_id).filter((x): x is string => !!x);
  for (let i = 0; i < enDrive.length; i += 8) await Promise.all(enDrive.slice(i, i + 8).map((id) => papelera(id).catch(() => {})));
}

/**
 * Pasa a Drive las HD que todavía están en el bucket de Supabase (de a tandas, para no cortar por tiempo).
 * Devuelve cuántas movió y cuántas quedan.
 */
export async function moverHDaDrive(limite = 25) {
  const sb = db();
  const { data } = await sb
    .from('gv_photos')
    .select('id,event_id,hd_path,gv_events(id,name,slug)')
    .not('hd_path', 'is', null)
    .is('hd_drive_id', null)
    .limit(limite);
  let movidas = 0;
  for (const f of data ?? []) {
    const ev = f.gv_events as unknown as { id: string; name: string; slug: string } | null;
    if (!ev) continue;
    const { data: blob } = await sb.storage.from(BUCKET_VENTAS).download(f.hd_path as string);
    if (!blob) continue;
    const id = await subirADrive(ev, `${f.id}.jpg`, Buffer.from(await blob.arrayBuffer()));
    // Primero se anota en la base y recién después se borra del bucket: si algo falla, la foto nunca queda sin HD
    const { error } = await sb.from('gv_photos').update({ hd_drive_id: id, hd_path: null }).eq('id', f.id);
    if (error) {
      await papelera(id).catch(() => {});
      continue;
    }
    await sb.storage.from(BUCKET_VENTAS).remove([f.hd_path as string]);
    movidas++;
  }
  const { count } = await sb.from('gv_photos').select('id', { count: 'exact', head: true }).not('hd_path', 'is', null).is('hd_drive_id', null);
  return { movidas, quedan: count ?? 0 };
}

export async function hdPendientesDeMover() {
  const { count } = await db().from('gv_photos').select('id', { count: 'exact', head: true }).not('hd_path', 'is', null).is('hd_drive_id', null);
  return count ?? 0;
}
