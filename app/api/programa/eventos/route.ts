import { NextResponse } from 'next/server';
import { db, siteUrl } from '@/lib/server';
import { fotografoDelToken } from '@/lib/tokensSubida';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Eventos del fotógrafo dueño del token, para elegir a cuál sube el programa. */
export async function GET(req: Request) {
  const f = await fotografoDelToken(req);
  if (!f) return NextResponse.json({ error: 'Esta notebook no está vinculada a ninguna cuenta' }, { status: 401 });
  const { data, error } = await db()
    .from('gv_events')
    .select('slug,name,created_at')
    .eq('fotografo_id', f.id)
    .is('archived_at', null)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ fotografo: { nombre: f.nombre }, sitio: siteUrl(), eventos: data });
}
