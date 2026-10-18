import { timingSafeEqual, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { BUCKET, broadcast, db, getEventBySlug, publicUrl, type EventRow } from '@/lib/server';
import { borrarHD, guardarHD } from '@/lib/hd';
import { versionesConMarca } from '@/lib/marca-de-agua';
import { accesoEvento } from '@/lib/acceso';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60; // la HD sube a Google Drive

/**
 * Endpoint que usan el script de la notebook (uploader/subir.mjs) y la subida web del panel.
 * El script se autentica con la contraseña del panel: la notebook no necesita claves de Supabase.
 */
async function esAdminOScript(req: Request) {
  const pass = process.env.ADMIN_PASSWORD || '';
  // Desde el panel admin (sesión iniciada) o desde el script con la contraseña
  const c = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (pass && c && c === (await adminToken())) return true;
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!pass || !got) return false;
  const a = Buffer.from(pass);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Admin o script con la contraseña, o el fotógrafo dueño del evento (subida web desde su panel). */
async function authorized(req: Request, ev: EventRow) {
  return (await esAdminOScript(req)) || !!(await accesoEvento(ev.id));
}

/** Texto de la marca de agua: el nombre del estudio dueño del evento (o el del evento si no tiene). */
async function textoMarca(fotografoId: string | null | undefined, evento: string) {
  if (!fotografoId) return evento;
  const { data } = await db().from('fotografos').select('nombre').eq('id', fotografoId).maybeSingle();
  return (data?.nombre as string | undefined) || evento;
}

const deny = () => NextResponse.json({ error: 'Contraseña incorrecta' }, { status: 401 });
const noExiste = (slug: string) => NextResponse.json({ error: `No existe el evento "${slug}"` }, { status: 404 });

/** Datos del evento + números de cámara que ya están subidos (para no repetir). */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get('evento') || '';
  const ev = await getEventBySlug(slug);
  // Sin acceso, el mismo 401 exista o no el evento (no deja averiguar links)
  if (!ev) return (await esAdminOScript(req)) ? noExiste(slug) : deny();
  if (!(await authorized(req, ev))) return deny();

  const names: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from('gv_photos')
      .select('original_name')
      .eq('event_id', ev.id)
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    names.push(...data.map((r) => r.original_name as string));
    if (data.length < 1000) break;
  }
  return NextResponse.json({ event: { id: ev.id, name: ev.name, slug: ev.slug }, names });
}

/** Recibe una foto ya achicada (web + miniatura) y la publica. */
export async function POST(req: Request) {
  const form = await req.formData();
  const slug = String(form.get('evento') || '');
  const name = String(form.get('name') || '').trim().toUpperCase();
  const width = Number(form.get('w'));
  const height = Number(form.get('h'));
  const color = String(form.get('color') || '') || null;
  const web = form.get('web');
  const thumb = form.get('thumb');

  if (!name || !(web instanceof File) || !(thumb instanceof File) || !width || !height) {
    return NextResponse.json({ error: 'Datos incompletos' }, { status: 400 });
  }
  const ev = await getEventBySlug(slug);
  if (!ev) return (await esAdminOScript(req)) ? noExiste(slug) : deny();
  if (!(await authorized(req, ev))) return deny();

  const sb = db();
  const { data: existe } = await sb
    .from('gv_photos')
    .select('id')
    .eq('event_id', ev.id)
    .eq('original_name', name)
    .maybeSingle();
  if (existe) return NextResponse.json({ dup: true });

  const id = randomUUID();
  const webPath = `${ev.id}/${id}.jpg`;
  const thumbType = thumb.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
  let thumbPath = `${ev.id}/${id}_t.${thumbType === 'image/jpeg' ? 'jpg' : 'webp'}`;
  let hd: { hd_path: string | null; hd_drive_id: string | null } | null = null;
  let ancho = width;
  let alto = height;
  const up = (bucket: string, path: string, file: File | Buffer, type: string) =>
    sb.storage.from(bucket).upload(path, file, { contentType: type, cacheControl: '31536000', upsert: false });
  const limpiar = async () => {
    await sb.storage.from(BUCKET).remove([webPath, thumbPath]);
    if (hd) await borrarHD([hd]);
  };

  if (ev.modo === 'venta') {
    // Evento en venta: la foto limpia va a Google Drive (o al bucket privado si Drive no está conectado);
    // la galería muestra copias con marca de agua
    thumbPath = `${ev.id}/${id}_t.jpg`;
    const original = Buffer.from(await web.arrayBuffer());
    let versiones: Awaited<ReturnType<typeof versionesConMarca>>;
    try {
      versiones = await versionesConMarca(original, await textoMarca(ev.fotografo_id, ev.name));
    } catch {
      return NextResponse.json({ error: 'No se pudo procesar la foto' }, { status: 422 });
    }
    ancho = versiones.muestra.width;
    alto = versiones.muestra.height;
    const [h, a, b] = await Promise.all([
      guardarHD(ev, id, original).catch((e: Error) => e),
      up(BUCKET, webPath, versiones.muestra.data, 'image/jpeg'),
      up(BUCKET, thumbPath, versiones.mini.data, 'image/jpeg'),
    ]);
    if (!(h instanceof Error)) hd = h;
    if (h instanceof Error || a.error || b.error) {
      await limpiar();
      return NextResponse.json({ error: (h instanceof Error ? h : a.error || b.error)!.message }, { status: 502 });
    }
  } else {
    const [a, b] = await Promise.all([up(BUCKET, webPath, web, 'image/jpeg'), up(BUCKET, thumbPath, thumb, thumbType)]);
    if (a.error || b.error) {
      await limpiar();
      return NextResponse.json({ error: (a.error || b.error)!.message }, { status: 502 });
    }
  }

  const { data: row, error } = await sb
    .from('gv_photos')
    .insert({
      id,
      event_id: ev.id,
      web_path: webPath,
      thumb_path: thumbPath,
      hd_path: hd?.hd_path ?? null,
      hd_drive_id: hd?.hd_drive_id ?? null,
      con_marca: !!hd,
      width: ancho,
      height: alto,
      color,
      original_name: name,
    })
    .select('id,created_at')
    .single();
  if (error) {
    await limpiar();
    if (error.code === '23505') return NextResponse.json({ dup: true });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await broadcast(ev.id, 'foto', {
    id: row.id,
    thumb: publicUrl(thumbPath),
    web: publicUrl(webPath),
    w: ancho,
    h: alto,
    color: color || '#222',
    name,
    at: row.created_at,
  });
  return NextResponse.json({ ok: true, id: row.id });
}
