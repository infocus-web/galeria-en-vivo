import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { requireAccesoEvento } from '@/lib/acceso';
import { BUCKET, BUCKET_VENTAS, broadcast, db, getEventById, publicUrl, textoMarca } from '@/lib/server';
import { leerHD } from '@/lib/hd';
import { versionesConMarca } from '@/lib/marca-de-agua';
import { guardarCopiaLupa } from '@/lib/lupaServidor';
import { borrarMuestrasViejas, muestrasDesactualizadas } from '@/lib/muestras';
import { nivelSuavizado, rutasMuestra } from '@/lib/suavizado';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Fotos que se procesan por llamada: el panel llama de nuevo hasta que no quede ninguna. */
const TANDA = 12;
const A_LA_VEZ = 3;

/** Vuelve a armar las muestras ya subidas con el difuminado elegido en el evento. La HD no se toca. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAccesoEvento(id);
  const sb = db();
  const ev = await getEventById(id);
  if (!ev) return NextResponse.json({ error: 'No existe el evento.' }, { status: 404 });
  if (ev.modo !== 'venta') return NextResponse.json({ error: 'El evento no está en venta.' }, { status: 400 });

  const nivel = nivelSuavizado(ev.suavizado);
  const { data, error: e0 } = await muestrasDesactualizadas(id, nivel, TANDA);
  if (e0) return NextResponse.json({ error: 'No se pudieron leer las fotos.' }, { status: 500 });
  const fotos = data ?? [];
  const marca = await textoMarca(ev.fotografo_id, ev.name);
  let fallidas = 0;

  const procesar = async (p: (typeof fotos)[number]) => {
    // La copia limpia de la lupa (1600 px) alcanza y es mucho más rápida que bajar la HD de Drive
    const { data: copia } = await sb.storage.from(BUCKET_VENTAS).download(`lupa/${p.web_path}`);
    const limpia = copia ? Buffer.from(await copia.arrayBuffer()) : await leerHD(p);
    if (!limpia) throw new Error('No se encontró la foto limpia');
    const original = Buffer.from(limpia);
    const v = await versionesConMarca(original, marca, nivel);

    const { web, thumb } = rutasMuestra(id, p.id as string, nivel);
    const opts = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: true };
    const [a, b] = await Promise.all([sb.storage.from(BUCKET).upload(web, v.muestra.data, opts), sb.storage.from(BUCKET).upload(thumb, v.mini.data, opts)]);
    if (a.error || b.error) throw new Error((a.error || b.error)!.message);
    await guardarCopiaLupa(web, original).catch((e) => console.error('copia lupa', p.id, e));

    // Solo si nadie la reemplazó mientras tanto
    const { data: act, error } = await sb
      .from('gv_photos')
      .update({ web_path: web, thumb_path: thumb, width: v.muestra.width, height: v.muestra.height })
      .eq('id', p.id)
      .eq('web_path', p.web_path)
      .select('id');
    if (error) throw new Error(error.message);
    if (!act?.length) return;
    if (!p.hidden)
      await broadcast(id, 'reemplazada', {
        id: p.id,
        thumb: publicUrl(thumb),
        web: publicUrl(web),
        w: v.muestra.width,
        h: v.muestra.height,
        color: p.color || '#222',
        name: p.original_name,
        at: p.created_at,
        tomada: p.tomada_at ?? null,
      });
    // Si no se puede borrar la vieja, la foto igual quedó bien
    await borrarMuestrasViejas(p.id as string, [p.web_path as string, p.thumb_path as string]).catch((e) => console.error('muestra vieja', p.id, e));
  };

  for (let i = 0; i < fotos.length; i += A_LA_VEZ) {
    const r = await Promise.allSettled(fotos.slice(i, i + A_LA_VEZ).map(procesar));
    r.forEach((x, k) => {
      if (x.status === 'rejected') {
        fallidas++;
        console.error('Difuminado falló', fotos[i + k].id, x.reason);
      }
    });
  }

  // Los pedidos de impresión del cliente guardan la miniatura: se actualiza para que no quede rota
  if (fotos.length > fallidas) {
    const { data: pedidos } = await sb.from('gv_print_orders').select('id,items').eq('event_id', id);
    const { data: ahora } = pedidos?.length
      ? await sb.from('gv_photos').select('id,thumb_path').in('id', fotos.map((f) => f.id as string))
      : { data: null };
    const mini = new Map((ahora ?? []).map((f) => [f.id as string, publicUrl(f.thumb_path as string)]));
    for (const o of pedidos ?? []) {
      const items = o.items as { id: string; thumb: string }[];
      if (!items.some((x) => mini.has(x.id))) continue;
      await sb.from('gv_print_orders').update({ items: items.map((x) => ({ ...x, thumb: mini.get(x.id) ?? x.thumb })) }).eq('id', o.id);
    }
  }

  const { count, error: e1 } = await muestrasDesactualizadas(id, nivel);
  if (e1) return NextResponse.json({ error: 'No se pudieron contar las fotos.' }, { status: 500 });
  revalidatePath(`/admin/${id}`);
  revalidatePath(`/panel/eventos/${id}`);
  revalidatePath(`/e/${ev.slug}`);
  // Si toda una tanda falló, se corta para no quedar en un bucle
  return NextResponse.json({ restantes: count ?? 0, trabada: fotos.length > 0 && fallidas === fotos.length });
}
