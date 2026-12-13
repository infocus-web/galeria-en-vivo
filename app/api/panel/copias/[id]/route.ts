import { Zip, ZipPassThrough, strToU8 } from 'fflate';
import { accesoEvento } from '@/lib/acceso';
import { prepararCopia } from '@/lib/copiasImpresion';
import { leerHD, tieneHD, type FotoHD } from '@/lib/hd';
import type { Copia } from '@/lib/precios';
import { db } from '@/lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const limpio = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'foto';

/**
 * ZIP con las copias impresas de una venta, listas para imprimir: una carpeta por tamaño, con el encuadre y el
 * blanco y negro que eligió el invitado. Solo el admin o el fotógrafo dueño del evento.
 * /api/panel/copias/<venta>
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new Response('Venta inválida', { status: 400 });
  const sb = db();
  const { data: v } = await sb.from('gv_ventas').select('id,event_id,estado,comprador_nombre,copias,created_at').eq('id', id).maybeSingle();
  if (!v || !(await accesoEvento(v.event_id as string))) return new Response('Venta no encontrada', { status: 404 });
  const copias = (v.copias ?? []) as Copia[];
  if (v.estado !== 'aprobado' || !copias.length) return new Response('Esta venta no tiene copias pagas', { status: 404 });

  const [{ data: ev }, { data: fotos }] = await Promise.all([
    sb.from('gv_events').select('name').eq('id', v.event_id).maybeSingle(),
    sb.from('gv_photos').select('id,original_name,hd_path,hd_drive_id').in('id', [...new Set(copias.map((c) => c.foto))]),
  ]);
  const porId = new Map((fotos ?? []).map((f) => [f.id as string, f as { original_name: string } & FotoHD]));
  const comprador = limpio(String(v.comprador_nombre || 'comprador'));
  const ordenadas = [...copias].sort((a, b) => a.tamano.localeCompare(b.tamano));

  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const zip = new Zip((err, chunk, final) => {
        if (err) return ctrl.error(err);
        ctrl.enqueue(chunk);
        if (final) ctrl.close();
      });
      const lineas: string[] = [];
      const faltan: string[] = [];
      const usados = new Set<string>();
      for (const c of ordenadas) {
        const f = porId.get(c.foto);
        const nombre = f?.original_name || c.foto.slice(0, 8);
        // Nunca la muestra con marca de agua: si falta la HD, se avisa en el LEEME
        const datos = f && tieneHD(f) ? await leerHD(f) : null;
        let archivo: Uint8Array | null = null;
        if (datos) archivo = await prepararCopia(datos, c.tamano, c.encuadre).catch(() => null);
        if (!archivo) {
          faltan.push(`${nombre} (${c.tamano})`);
          continue;
        }
        const base = `${c.tamano} cm/${comprador}_${limpio(nombre)}${c.encuadre?.byn ? '_BYN' : ''}${c.cant > 1 ? `_x${c.cant}` : ''}`;
        let ruta = `${base}.jpg`;
        for (let k = 2; usados.has(ruta); k++) ruta = `${base}_${k}.jpg`;
        usados.add(ruta);
        const entrada = new ZipPassThrough(ruta); // las JPG ya están comprimidas
        zip.add(entrada);
        entrada.push(archivo, true);
        const ajuste = c.encuadre
          ? `encuadre elegido${c.encuadre.byn ? ', blanco y negro' : ''}${c.encuadre.aceptaRiesgo ? ', más zoom del recomendado (aceptado por el cliente)' : ''}`
          : 'sin ajuste (foto completa, a color)';
        lineas.push(`${c.tamano}\t${c.cant}\t${nombre}\t${ajuste}`);
      }
      const txt =
        `${ev?.name ?? 'Evento'} — copias de ${v.comprador_nombre}\r\n` +
        `${copias.reduce((s, c) => s + c.cant, 0)} copias\r\n\r\n` +
        `TAMAÑO\tCANT.\tFOTO\tAJUSTE\r\n${lineas.join('\r\n')}\r\n` +
        `\r\nLas fotos con encuadre ya van recortadas a la proporción del papel: imprimilas sin volver a recortar.\r\n` +
        (faltan.length ? `\r\nATENCIÓN, no se encontró el original de: ${faltan.join(', ')}\r\n` : '');
      const leeme = new ZipPassThrough('LEEME - copias.txt');
      zip.add(leeme);
      leeme.push(strToU8(txt), true);
      zip.end();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="copias-${limpio(String(ev?.name || 'evento')).toLowerCase()}-${comprador.toLowerCase()}.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
