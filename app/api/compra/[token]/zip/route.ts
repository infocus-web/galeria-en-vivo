import { Zip, ZipPassThrough } from 'fflate';
import { BUCKET_VENTAS, db } from '@/lib/server';
import { FOTOS_POR_ZIP as POR_PARTE, fotosDeVenta, ventaPorToken } from '@/lib/ventas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * ZIP con las fotos compradas, en alta y sin marca. Se arma mientras se descarga (stream),
 * sin juntar todo en memoria. /api/compra/<token>/zip?parte=1
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await ventaPorToken(token);
  if (!v || v.estado !== 'aprobado') return new Response('Compra no encontrada', { status: 404 });

  const todas = await fotosDeVenta(v);
  const partes = Math.max(1, Math.ceil(todas.length / POR_PARTE));
  const parte = Math.min(partes, Math.max(1, Number(new URL(req.url).searchParams.get('parte')) || 1));
  const fotos = todas.slice((parte - 1) * POR_PARTE, parte * POR_PARTE);
  if (!fotos.length) return new Response('La compra no tiene fotos para descargar', { status: 404 });

  const { data: ev } = await db().from('gv_events').select('name').eq('id', v.event_id).maybeSingle();
  const base = ((ev?.name as string) || 'fotos').normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'fotos';
  const nombreZip = partes > 1 ? `${base}-parte-${parte}-de-${partes}.zip` : `${base}.zip`;

  const sb = db();
  const usados = new Set<string>();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const zip = new Zip((err, chunk, final) => {
        if (err) return ctrl.error(err);
        ctrl.enqueue(chunk);
        if (final) ctrl.close();
      });
      for (const f of fotos) {
        const { data } = await sb.storage.from(BUCKET_VENTAS).download(f.hd_path);
        if (!data) continue;
        // Nombre original de la cámara, sin repetir
        let nombre = (f.original_name || f.id).replace(/\.[^.]+$/, '').replace(/[\/:*?"<>|]/g, '_');
        while (usados.has(nombre)) nombre += '_';
        usados.add(nombre);
        const entrada = new ZipPassThrough(`${nombre}.jpg`); // los JPG ya vienen comprimidos
        zip.add(entrada);
        entrada.push(new Uint8Array(await data.arrayBuffer()), true);
      }
      zip.end();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${nombreZip}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
