import { NextResponse } from 'next/server';
import { accesoEvento } from '@/lib/acceso';
import { BUCKET_VENTAS, db, getEventById, publicUrl } from '@/lib/server';
import { huellaSQL } from '@/lib/caras';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const POR_TANDA = 12;

/**
 * Análisis de caras para la búsqueda por selfie (lo hace el navegador del fotógrafo, en el panel del evento).
 * GET: cuántas fotos faltan y las próximas para analizar (con la versión nítida en los eventos en venta).
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ev = await getEventById(id);
  if (!ev || !(await accesoEvento(ev.id))) return NextResponse.json({ error: 'No encontrado' }, { status: 404 });
  const sb = db();

  const [{ count: total }, { count: faltan }, { data }] = await Promise.all([
    sb.from('gv_photos').select('id', { count: 'exact', head: true }).eq('event_id', ev.id),
    sb.from('gv_photos').select('id', { count: 'exact', head: true }).eq('event_id', ev.id).is('caras_at', null),
    sb
      .from('gv_photos')
      .select('id,web_path,hd_path,hd_drive_id')
      .eq('event_id', ev.id)
      .is('caras_at', null)
      .order('created_at', { ascending: true })
      .limit(POR_TANDA),
  ]);

  const fotos = data ?? [];
  let pendientes: { id: string; url: string }[];
  if (ev.modo === 'venta') {
    // La muestra pública está difuminada: se analiza la copia nítida de la lupa (bucket privado, link por 10 minutos)
    const { fuenteLupa } = await import('@/lib/lupaServidor');
    pendientes = [];
    for (const f of fotos) {
      const ruta = `lupa/${f.web_path}`;
      let { data: firmada } = await sb.storage.from(BUCKET_VENTAS).createSignedUrl(ruta, 600);
      if (!firmada) {
        // Todavía no tiene la copia nítida: se arma desde la HD y se guarda
        await fuenteLupa(f).catch(() => null);
        ({ data: firmada } = await sb.storage.from(BUCKET_VENTAS).createSignedUrl(ruta, 600));
      }
      // Sin copia nítida no se puede analizar: se usa la muestra (peor, pero algo encuentra)
      pendientes.push({ id: f.id, url: firmada?.signedUrl ?? publicUrl(f.web_path) });
    }
  } else {
    pendientes = fotos.map((f) => ({ id: f.id, url: publicUrl(f.web_path) }));
  }

  return NextResponse.json(
    { total: total ?? 0, listas: (total ?? 0) - (faltan ?? 0), pendientes },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/** POST: guarda las huellas de las caras encontradas en cada foto (o ninguna) y la marca como analizada. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ev = await getEventById(id);
  if (!ev || !(await accesoEvento(ev.id))) return NextResponse.json({ error: 'No encontrado' }, { status: 404 });

  const body = (await req.json().catch(() => null)) as { fotos?: { id?: unknown; caras?: unknown }[] } | null;
  const fotos = (body?.fotos ?? []).slice(0, POR_TANDA * 2);
  const ids = fotos.map((f) => f.id).filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x));
  if (!ids.length) return NextResponse.json({ error: 'Sin fotos' }, { status: 400 });

  const sb = db();
  // Solo fotos de este evento
  const { data: propias } = await sb.from('gv_photos').select('id').eq('event_id', ev.id).in('id', ids);
  const validas = new Set((propias ?? []).map((p) => p.id as string));

  const filas: { event_id: string; photo_id: string; huella: string }[] = [];
  for (const f of fotos) {
    if (typeof f.id !== 'string' || !validas.has(f.id) || !Array.isArray(f.caras)) continue;
    for (const c of f.caras.slice(0, 40)) {
      const h = huellaSQL(c);
      if (h) filas.push({ event_id: ev.id, photo_id: f.id, huella: h });
    }
  }

  const listas = [...validas];
  if (!listas.length) return NextResponse.json({ ok: true, caras: 0 });
  // Si una foto se vuelve a analizar, se reemplazan sus caras
  await sb.from('gv_caras').delete().in('photo_id', listas);
  if (filas.length) {
    const { error } = await sb.from('gv_caras').insert(filas);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await sb.from('gv_photos').update({ caras_at: new Date().toISOString() }).in('id', listas);
  return NextResponse.json({ ok: true, caras: filas.length });
}
