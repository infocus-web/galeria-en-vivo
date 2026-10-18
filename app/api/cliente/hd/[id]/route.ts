import { getClientEvent } from '@/lib/client';
import { CAMPOS_HD, descargaHD, tieneHD } from '@/lib/hd';
import { db } from '@/lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Foto limpia para el cliente que contrató el evento (solo con su sesión y solo de su evento). */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ev = await getClientEvent();
  if (!ev) return new Response('No autorizado', { status: 401 });
  const { data } = await db().from('gv_photos').select(`id,original_name,${CAMPOS_HD}`).eq('id', id).eq('event_id', ev.id).maybeSingle();
  const f = data as { id: string; original_name: string; hd_path: string | null; hd_drive_id: string | null } | null;
  if (!f || !tieneHD(f)) return new Response('Foto no encontrada', { status: 404 });
  return descargaHD(f, f.original_name || f.id);
}
