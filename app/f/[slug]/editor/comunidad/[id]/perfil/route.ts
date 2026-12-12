import { NextResponse, type NextRequest } from 'next/server';
import { db } from '@/lib/server';
import { adminPorCuenta } from '@/lib/acceso';
import { esDominioEditor } from '@/lib/dominios';
import { BUCKET_PERFILES, miembroActual, postVisible } from '@/lib/comunidad';

export const dynamic = 'force-dynamic';

/** Descarga de un perfil de la comunidad: solo con After RAW activo. Lleva a un enlace firmado que dura 10 minutos. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const [yo, admin] = await Promise.all([miembroActual(), adminPorCuenta()]);
  const atras = new URL(esDominioEditor(req.headers.get('host')) ? `/comunidad/${id}` : `/f/${slug}/editor/comunidad/${id}`, req.url);
  if (!yo?.vigente && !admin) return NextResponse.redirect(atras);
  const p = await postVisible(id, yo?.id ?? null, admin);
  if (!p?.perfil_path) return NextResponse.redirect(atras);

  const nombre = `${p.titulo.normalize('NFD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'perfil'}.afterraw`;
  const sb = db();
  const { data, error } = await sb.storage.from(BUCKET_PERFILES).createSignedUrl(p.perfil_path, 600, { download: nombre });
  if (error || !data) return NextResponse.redirect(atras);
  if (p.estado === 'aprobado' && p.user_id !== yo?.id) await sb.rpc('comunidad_sumar_descarga', { p: p.id });
  return NextResponse.redirect(data.signedUrl);
}
