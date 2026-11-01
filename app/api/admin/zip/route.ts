import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import { BUCKET, db, getPrintOrder, printSizesOf, type EventRow } from '@/lib/server';
import { leerHD, tieneHD, type FotoHD } from '@/lib/hd';
import { accesoEvento } from '@/lib/acceso';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300; // con originales de ~3 MB, un pedido grande tarda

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
    .select('id,web_path,hd_path,hd_drive_id,hd_original')
    .in(
      'id',
      items.map((i) => i.id)
    );
  // Para imprimir se usa el original exportado (en Drive). Si una foto no lo tiene todavía, va la mejor copia
  // que haya (la HD de los eventos en venta o la versión web) y el LEEME lo avisa.
  type Archivo = { web_path: string; hd_original: boolean } & FotoHD;
  const pathOf = new Map((photos ?? []).map((p) => [p.id as string, p as Archivo]));

  const bajar = async (arch: Archivo): Promise<Uint8Array | null> => {
    if (tieneHD(arch)) return leerHD(arch);
    const { data } = await sb.storage.from(BUCKET).download(arch.web_path);
    return data ? new Uint8Array(await data.arrayBuffer()) : null;
  };

  const ordenados = [...items].sort((a, b) => (a.size === b.size ? a.name.localeCompare(b.name) : a.size.localeCompare(b.size)));
  const lineas: string[] = [];
  const faltan: string[] = [];
  const sinOriginal: string[] = [];

  // El ZIP se arma mientras se descarga: con originales no entra entero en la respuesta (límite de 4,5 MB)
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const zip = new Zip((err, chunk, final) => {
        if (err) return ctrl.error(err);
        ctrl.enqueue(chunk);
        if (final) ctrl.close();
      });
      // Se bajan de a 4 adelantadas y se agregan en orden
      const PARALELO = 4;
      const pendientes: Promise<Uint8Array | null>[] = [];
      const pedir = (k: number) => {
        const arch = pathOf.get(ordenados[k].id);
        pendientes[k] = arch ? bajar(arch).catch(() => null) : Promise.resolve(null);
      };
      for (let k = 0; k < Math.min(PARALELO, ordenados.length); k++) pedir(k);
      for (let k = 0; k < ordenados.length; k++) {
        if (k + PARALELO < ordenados.length) pedir(k + PARALELO);
        const i = ordenados[k];
        const buf = await pendientes[k];
        delete pendientes[k];
        if (!buf) {
          faltan.push(i.name);
          continue;
        }
        if (!pathOf.get(i.id)?.hd_original) sinOriginal.push(i.name);
        const archivo = i.qty > 1 ? `${i.name} (x${i.qty}).jpg` : `${i.name}.jpg`;
        const entrada = new ZipPassThrough(`${i.size} cm/${archivo}`); // las JPG ya están comprimidas
        zip.add(entrada);
        entrada.push(buf, true);
        lineas.push(`${i.size}\t${i.name}\t${i.qty}`);
      }

      const resumen = new Map<string, number>();
      for (const i of items) resumen.set(i.size, (resumen.get(i.size) || 0) + i.qty);
      const txt =
        `${eventName} — ${nombre}\r\n` +
        `${items.length} fotos, ${items.reduce((a, i) => a + i.qty, 0)} copias\r\n` +
        [...resumen.entries()].map(([s, n]) => `  ${s} cm: ${n} copias`).join('\r\n') +
        `\r\n\r\nTAMAÑO\tFOTO\tCANTIDAD\r\n${lineas.join('\r\n')}\r\n` +
        (faltan.length ? `\r\nNo se encontraron: ${faltan.join(', ')}\r\n` : '') +
        (sinOriginal.length
          ? `\r\nATENCIÓN: estas fotos van en la versión web (más chica), porque su original todavía no se subió:\r\n${sinOriginal.join(', ')}\r\n` +
            `Corré la subida con --solo-originales sobre la carpeta del evento y volvé a descargar el ZIP.\r\n`
          : `\r\nTodas las fotos son los originales exportados.\r\n`);
      const leeme = new ZipPassThrough('LEEME - pedido.txt');
      zip.add(leeme);
      leeme.push(strToU8(txt), true);
      zip.end();
    },
  });

  const slug = eventName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${slug || 'evento'}-${nombre}.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
