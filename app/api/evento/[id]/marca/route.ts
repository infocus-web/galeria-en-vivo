import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAccesoEvento } from '@/lib/acceso';
import { BUCKET, broadcast, db } from '@/lib/server';
import { guardarHD } from '@/lib/hd';
import { versionesConMarca } from '@/lib/marca-de-agua';
import { guardarCopiaLupa } from '@/lib/lupaServidor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Fotos que se procesan por llamada: el panel llama de nuevo hasta que no quede ninguna. */
const TANDA = 12;
const A_LA_VEZ = 3;

type Foto = { id: string; web_path: string; thumb_path: string; hd_path: string | null; hd_drive_id: string | null };

/** Texto de la marca de agua: el nombre del estudio dueño del evento (o el del evento si no tiene). */
async function textoMarca(fotografoId: string | null | undefined, evento: string) {
  if (!fotografoId) return evento;
  const { data } = await db().from('fotografos').select('nombre').eq('id', fotografoId).maybeSingle();
  return (data?.nombre as string | undefined) || evento;
}

/**
 * Pasa a venta un evento que ya tiene fotos: a cada foto sin marca le pone la marca de agua,
 * guarda la limpia como HD (para entregarla al comprador) y borra la copia limpia pública.
 * Cuando no queda ninguna sin marca, el evento queda en modo venta.
 */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAccesoEvento(id);
  const sb = db();
  const { data: ev } = await sb.from('gv_events').select('id,name,slug,fotografo_id,modo').eq('id', id).maybeSingle();
  if (!ev) return NextResponse.json({ error: 'No existe el evento.' }, { status: 404 });

  const { data } = await sb
    .from('gv_photos')
    .select('id,web_path,thumb_path,hd_path,hd_drive_id')
    .eq('event_id', id)
    .eq('con_marca', false)
    .order('created_at', { ascending: true })
    .limit(TANDA);
  const fotos = (data ?? []) as Foto[];
  const marca = await textoMarca(ev.fotografo_id as string | null, ev.name as string);
  let fallidas = 0;

  const procesar = async (p: Foto) => {
    const { data: limpia } = await sb.storage.from(BUCKET).download(p.web_path);
    if (!limpia) throw new Error('No se encontró la foto');
    const original = Buffer.from(await limpia.arrayBuffer());
    const v = await versionesConMarca(original, marca);

    // La limpia queda como HD para el comprador (si ya tenía su original en HD, se usa ese)
    let hd = { hd_path: p.hd_path, hd_drive_id: p.hd_drive_id };
    if (!hd.hd_path && !hd.hd_drive_id) {
      try {
        hd = await guardarHD(ev as { id: string; name: string; slug: string }, p.id, original);
      } catch (e) {
        // Reintento de una foto que ya había guardado su HD en el bucket privado
        if (!/exist/i.test((e as Error).message)) throw e;
        hd = { hd_path: `${id}/${p.id}.jpg`, hd_drive_id: null };
      }
    }

    // Rutas nuevas: las limpias quedaron en la caché del navegador y del CDN con la ruta vieja
    const web = `${id}/${p.id}_m.jpg`;
    const thumb = `${id}/${p.id}_mt.jpg`;
    const opts = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: true };
    const [a, b] = await Promise.all([sb.storage.from(BUCKET).upload(web, v.muestra.data, opts), sb.storage.from(BUCKET).upload(thumb, v.mini.data, opts)]);
    if (a.error || b.error) throw new Error((a.error || b.error)!.message);
    // La copia de la lupa nítida queda lista desde ya (si falla, se arma la primera vez que se usa)
    await guardarCopiaLupa(web, original).catch((e) => console.error('copia lupa', p.id, e));

    const { error } = await sb
      .from('gv_photos')
      .update({ web_path: web, thumb_path: thumb, ...hd, con_marca: true, width: v.muestra.width, height: v.muestra.height })
      .eq('id', p.id);
    if (error) throw new Error(error.message);
    const viejas = [p.web_path, p.thumb_path].filter((x) => x !== web && x !== thumb);
    if (viejas.length) {
      // Un evento duplicado (ej. la galería de ejemplo en venta) usa los mismos archivos que el original:
      // solo se borran los que ya no usa ninguna otra foto
      const [w, t] = await Promise.all([
        sb.from('gv_photos').select('web_path').in('web_path', viejas).neq('id', p.id),
        sb.from('gv_photos').select('thumb_path').in('thumb_path', viejas).neq('id', p.id),
      ]);
      if (w.error || t.error) throw new Error((w.error || t.error)!.message);
      const enUso = new Set<string>([
        ...(w.data ?? []).map((r) => r.web_path as string),
        ...(t.data ?? []).map((r) => r.thumb_path as string),
      ]);
      const borrar = viejas.filter((x) => !enUso.has(x));
      if (borrar.length) await sb.storage.from(BUCKET).remove(borrar);
    }
  };

  for (let i = 0; i < fotos.length; i += A_LA_VEZ) {
    const r = await Promise.allSettled(fotos.slice(i, i + A_LA_VEZ).map(procesar));
    r.forEach((x, k) => {
      if (x.status === 'rejected') {
        fallidas++;
        console.error('Marca de agua falló', fotos[i + k].id, x.reason);
      }
    });
  }

  const { count } = await sb.from('gv_photos').select('id', { count: 'exact', head: true }).eq('event_id', id).eq('con_marca', false);
  const restantes = count ?? 0;
  // Todas con marca: recién ahora el evento pasa a venta
  if (restantes === 0 && ev.modo !== 'venta') {
    const { data: act } = await sb.from('gv_events').update({ modo: 'venta', allow_download: false }).eq('id', id).select('allow_download,allow_share,active').single();
    // La galería abierta reemplaza todos los valores con lo que llega: se manda el estado completo
    if (act) await broadcast(id, 'evento', { allowDownload: act.allow_download, allowShare: act.allow_share, active: act.active });
  }
  revalidatePath(`/panel/eventos/${id}`);
  revalidatePath(`/e/${ev.slug}`);
  // Si toda una tanda falló, se corta para no quedar en un bucle
  return NextResponse.json({ hechas: fotos.length - fallidas, restantes, trabada: fotos.length > 0 && fallidas === fotos.length });
}
