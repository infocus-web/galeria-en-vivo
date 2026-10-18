import { zipSync, strToU8 } from 'fflate';
import { BUCKET, db, getPrintOrder, printSizesOf, type EventRow } from '@/lib/server';
import { leerHD, tieneHD, type FotoHD } from '@/lib/hd';
import { accesoEvento } from '@/lib/acceso';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Item = { id: string; name: string; size: string; qty: number };

/**
 * ZIP de un pedido de impresión, con una carpeta por tamaño.
 *   /api/admin/zip?pedido=<id>   → pedido enviado por el cliente
 *   /api/admin/zip?evento=<id>   → selección actual (todavía no enviada)
 * Solo el admin o el fotógrafo dueño del evento.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const sb = db();
  let items: Item[] = [];
  let nombre = 'pedido';
  let eventName = '';

  if (q.get('pedido')) {
    const { data: o } = await sb.from('gv_print_orders').select('*').eq('id', q.get('pedido')!).maybeSingle();
    if (!o || !(await accesoEvento(o.event_id))) return new Response('Pedido no encontrado', { status: 404 });
    const { data: ev } = await sb.from('gv_events').select('name').eq('id', o.event_id).maybeSingle();
    eventName = (ev?.name as string) || '';
    items = o.items as Item[];
    nombre = `pedido-${o.number}`;
  } else if (q.get('evento')) {
    const { data: ev } = await sb.from('gv_events').select('*').eq('id', q.get('evento')!).maybeSingle();
    if (!ev || !(await accesoEvento(ev.id))) return new Response('Evento no encontrado', { status: 404 });
    eventName = (ev as EventRow).name;
    items = (await getPrintOrder(ev.id, printSizesOf(ev as EventRow))).items;
    nombre = 'seleccion-actual';
  } else {
    return new Response('Falta pedido o evento', { status: 400 });
  }
  if (!items.length) return new Response('El pedido no tiene fotos', { status: 404 });

  // Rutas de las imágenes
  const { data: photos } = await sb
    .from('gv_photos')
    .select('id,web_path,hd_path,hd_drive_id')
    .in(
      'id',
      items.map((i) => i.id)
    );
  // En eventos en venta la galería tiene marca de agua: para imprimir se usa la foto limpia (Drive o bucket privado)
  const pathOf = new Map((photos ?? []).map((p) => [p.id as string, p as { web_path: string } & FotoHD]));

  const files: Record<string, Uint8Array> = {};
  const lineas: string[] = [];
  const faltan: string[] = [];

  // Descarga de a 6 en paralelo
  for (let k = 0; k < items.length; k += 6) {
    await Promise.all(
      items.slice(k, k + 6).map(async (i) => {
        const arch = pathOf.get(i.id);
        if (!arch) return void faltan.push(i.name);
        let buf: Uint8Array | null = null;
        if (tieneHD(arch)) buf = await leerHD(arch);
        else {
          const { data } = await sb.storage.from(BUCKET).download(arch.web_path);
          buf = data ? new Uint8Array(await data.arrayBuffer()) : null;
        }
        if (!buf) return void faltan.push(i.name);
        const carpeta = `${i.size} cm`;
        const archivo = i.qty > 1 ? `${i.name} (x${i.qty}).jpg` : `${i.name}.jpg`;
        files[`${carpeta}/${archivo}`] = buf;
        lineas.push(`${i.size}\t${i.name}\t${i.qty}`);
      })
    );
  }

  lineas.sort();
  const resumen = new Map<string, number>();
  for (const i of items) resumen.set(i.size, (resumen.get(i.size) || 0) + i.qty);
  const txt =
    `${eventName} — ${nombre}\r\n` +
    `${items.length} fotos, ${items.reduce((a, i) => a + i.qty, 0)} copias\r\n` +
    [...resumen.entries()].map(([s, n]) => `  ${s} cm: ${n} copias`).join('\r\n') +
    `\r\n\r\nTAMAÑO\tFOTO\tCANTIDAD\r\n${lineas.join('\r\n')}\r\n` +
    (faltan.length ? `\r\nNo se encontraron: ${faltan.join(', ')}\r\n` : '') +
    `\r\nNota: son las versiones web (2048 px de lado mayor). Para imprimir en grande usá los originales con el mismo número.\r\n`;
  files['LEEME - pedido.txt'] = strToU8(txt);

  const zip = zipSync(files, { level: 0 }); // las JPG ya están comprimidas
  const slug = eventName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return new Response(Buffer.from(zip), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${slug || 'evento'}-${nombre}.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
