'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { CLIENT_COOKIE, findClientEvent, getClientEvent, signClient } from '@/lib/client';
import { BUCKET, broadcast, db, toClient, type PhotoRow } from '@/lib/server';

export async function clientLogin(_: unknown, form: FormData) {
  const ev = await findClientEvent(String(form.get('user') || ''), String(form.get('pass') || ''));
  if (!ev) {
    await new Promise((r) => setTimeout(r, 800));
    return { error: 'Usuario o clave incorrectos.' };
  }
  (await cookies()).set(CLIENT_COOKIE, signClient(ev.id), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 60,
  });
  redirect('/cliente/fotos');
}

export async function clientLogout() {
  (await cookies()).delete(CLIENT_COOKIE);
  redirect('/cliente');
}

/** Trae la foto solo si pertenece al evento de la sesión. */
async function ownPhoto(id: string) {
  const ev = await getClientEvent();
  if (!ev) redirect('/cliente');
  const { data } = await db()
    .from('gv_photos')
    .select('id,event_id,thumb_path,web_path,width,height,color,original_name,hidden,to_print,created_at')
    .eq('id', id)
    .eq('event_id', ev.id)
    .maybeSingle();
  return (data as PhotoRow | null) ?? null;
}

export async function setHidden(id: string, hidden: boolean) {
  const p = await ownPhoto(id);
  if (!p) return;
  await db().from('gv_photos').update({ hidden }).eq('id', id);
  // Avisa al instante a los celulares conectados
  if (hidden) await broadcast(p.event_id, 'borrada', { id });
  else await broadcast(p.event_id, 'foto', toClient(p));
  revalidatePath('/cliente/fotos');
}

export async function setToPrint(id: string, toPrint: boolean) {
  const p = await ownPhoto(id);
  if (!p) return;
  await db().from('gv_photos').update({ to_print: toPrint }).eq('id', id);
  revalidatePath('/cliente/fotos');
}

export async function deleteForever(id: string) {
  const p = await ownPhoto(id);
  if (!p) return;
  await db().from('gv_photos').delete().eq('id', id);
  await db().storage.from(BUCKET).remove([p.thumb_path, p.web_path]);
  await broadcast(p.event_id, 'borrada', { id });
  revalidatePath('/cliente/fotos');
}
