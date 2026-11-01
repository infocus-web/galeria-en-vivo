import { NextResponse } from 'next/server';
import { db, getEventBySlug } from '@/lib/server';
import { borrarHD } from '@/lib/hd';
import { abrirSubidaDirecta, datosArchivoDrive, driveListo, papelera } from '@/lib/drive';
import { autorizadoSubida, esAdminOScript, eventoNoExiste, sinPermiso } from '@/lib/subida';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Original exportado (el archivo tal cual sale de Lightroom) de una foto que ya está en la galería.
 * Es el que va al laboratorio y a las descargas en HD. Va directo de la notebook a Google Drive:
 *   1. POST  { evento, name, tamano, espera? }  → { url }  (o { ya: true } si ya estaba)
 *   2. la notebook hace PUT del archivo a esa url (Google devuelve { id })
 *   3. PATCH { evento, name, espera?, id }      → { ok: true }
 * `espera` = la versión retocada que está en espera en el panel (no la foto publicada).
 */

const MAXIMO = 60 * 1024 * 1024;
const NOMBRE = /^[A-Z0-9][A-Z0-9 _.()-]{0,119}$/;

type Destino = { tabla: 'gv_photos' | 'gv_reexportadas'; id: string; hd_path: string | null; hd_drive_id: string | null; hd_original: boolean };

async function destino(eventId: string, name: string, espera: boolean): Promise<Destino | null> {
  const tabla = espera ? 'gv_reexportadas' : 'gv_photos';
  const { data } = await db()
    .from(tabla)
    .select('id,hd_path,hd_drive_id,hd_original')
    .eq('event_id', eventId)
    .eq('original_name', name)
    .maybeSingle();
  return data ? { tabla, ...(data as Omit<Destino, 'tabla'>) } : null;
}

async function leerPedido(req: Request) {
  const b = (await req.json().catch(() => null)) as { evento?: string; name?: string; tamano?: number; espera?: boolean; id?: string } | null;
  const slug = String(b?.evento || '');
  const name = String(b?.name || '').trim().toUpperCase();
  const ev = await getEventBySlug(slug);
  if (!ev) return { error: (await esAdminOScript(req)) ? eventoNoExiste(slug) : sinPermiso() };
  if (!(await autorizadoSubida(req, ev))) return { error: sinPermiso() };
  if (!NOMBRE.test(name)) return { error: NextResponse.json({ error: 'Nombre de foto inválido' }, { status: 400 }) };
  return { ev, name, espera: !!b?.espera, tamano: Number(b?.tamano), id: String(b?.id || '') };
}

export async function POST(req: Request) {
  const p = await leerPedido(req);
  if ('error' in p) return p.error;
  const { ev, name, espera, tamano } = p;
  if (!Number.isFinite(tamano) || tamano <= 0 || tamano > MAXIMO) {
    return NextResponse.json({ error: 'Tamaño de archivo inválido' }, { status: 400 });
  }
  const d = await destino(ev.id, name, espera);
  if (!d) return NextResponse.json({ error: `${name} no está en la galería` }, { status: 404 });
  if (d.hd_original) return NextResponse.json({ ya: true });
  if (!(await driveListo())) {
    return NextResponse.json({ error: 'Google Drive no está conectado: conectalo desde el panel admin' }, { status: 503 });
  }
  try {
    const { url } = await abrirSubidaDirecta(ev, `${name}.jpg`, tamano);
    return NextResponse.json({ url });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

export async function PATCH(req: Request) {
  const p = await leerPedido(req);
  if ('error' in p) return p.error;
  const { ev, name, espera, id } = p;
  if (!/^[\w-]{10,200}$/.test(id)) return NextResponse.json({ error: 'Falta el id del archivo' }, { status: 400 });

  // Que el archivo exista, esté en la carpeta de este evento y sea el de esta foto
  const [arch, carpeta] = await Promise.all([
    datosArchivoDrive(id),
    db().from('gv_events').select('drive_carpeta_id').eq('id', ev.id).maybeSingle(),
  ]);
  const enCarpeta = !!carpeta.data?.drive_carpeta_id && !!arch?.parents?.includes(carpeta.data.drive_carpeta_id as string);
  if (!arch || arch.trashed || !enCarpeta || arch.name !== `${name}.jpg` || !(Number(arch.size) > 0)) {
    return NextResponse.json({ error: 'El archivo no llegó bien a Drive' }, { status: 422 });
  }

  const d = await destino(ev.id, name, espera);
  if (!d) {
    await papelera(id).catch(() => {});
    return NextResponse.json({ error: `${name} no está en la galería` }, { status: 404 });
  }
  if (d.hd_original) {
    // Llegaron dos subidas de la misma foto: queda la primera
    if (d.hd_drive_id !== id) await papelera(id).catch(() => {});
    return NextResponse.json({ ya: true });
  }
  const { error } = await db()
    .from(d.tabla)
    .update({ hd_drive_id: id, hd_path: null, hd_original: true })
    .eq('id', d.id)
    .eq('hd_original', false);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // La HD anterior (la copia achicada de los eventos en venta) ya no hace falta
  if (d.hd_path || (d.hd_drive_id && d.hd_drive_id !== id)) {
    await borrarHD([{ hd_path: d.hd_path, hd_drive_id: d.hd_drive_id !== id ? d.hd_drive_id : null }]).catch(() => {});
  }
  return NextResponse.json({ ok: true });
}
