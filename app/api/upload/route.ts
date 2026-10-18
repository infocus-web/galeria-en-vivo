import { timingSafeEqual, randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { BUCKET, broadcast, db, getEventBySlug, publicUrl, type EventRow } from '@/lib/server';
import { accesoEvento } from '@/lib/acceso';
import { fotografoDelToken } from '@/lib/tokensSubida';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * Endpoint que usan el script de la notebook (uploader/subir.mjs), el programa de los fotógrafos
 * (uploader/fotosenvivo.mjs) y la subida web del panel.
 * El script del admin se autentica con la contraseña del panel; el programa, con el token personal
 * del fotógrafo. La notebook no necesita claves de Supabase.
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

/** Admin o script con la contraseña, o el fotógrafo dueño del evento (con el token del programa o desde su panel). */
async function authorized(req: Request, ev: EventRow) {
  if (await esAdminOScript(req)) return true;
  const f = await fotografoDelToken(req);
  if (f) return !!ev.fotografo_id && ev.fotografo_id === f.id;
  return !!(await accesoEvento(ev.id));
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
  const thumbPath = `${ev.id}/${id}_t.${thumbType === 'image/jpeg' ? 'jpg' : 'webp'}`;
  const up = (path: string, file: File, type: string) =>
    sb.storage.from(BUCKET).upload(path, file, { contentType: type, cacheControl: '31536000', upsert: false });
  const [a, b] = await Promise.all([up(webPath, web, 'image/jpeg'), up(thumbPath, thumb, thumbType)]);
  if (a.error || b.error) {
    await sb.storage.from(BUCKET).remove([webPath, thumbPath]);
    return NextResponse.json({ error: (a.error || b.error)!.message }, { status: 502 });
  }

  const { data: row, error } = await sb
    .from('gv_photos')
    .insert({ id, event_id: ev.id, web_path: webPath, thumb_path: thumbPath, width, height, color, original_name: name })
    .select('id,created_at')
    .single();
  if (error) {
    await sb.storage.from(BUCKET).remove([webPath, thumbPath]);
    if (error.code === '23505') return NextResponse.json({ dup: true });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await broadcast(ev.id, 'foto', {
    id: row.id,
    thumb: publicUrl(thumbPath),
    web: publicUrl(webPath),
    w: width,
    h: height,
    color: color || '#222',
    name,
    at: row.created_at,
  });
  return NextResponse.json({ ok: true, id: row.id });
}
