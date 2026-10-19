import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { db } from '@/lib/server';
import { supabaseSesion } from '@/lib/supabase/server';

export type Fotografo = {
  id: string;
  nombre: string;
  slug: string;
  email: string;
  whatsapp: string | null;
  instagram: string | null;
  instagram_en_galeria: boolean;
  logo_path: string | null;
  color_marca: string | null;
  estado: 'pendiente' | 'aprobado' | 'suspendido';
  plan: 'gratis' | 'pro';
  creado_en: string;
};

export const FOTOGRAFO_FIELDS = 'id,nombre,slug,email,whatsapp,instagram,instagram_en_galeria,logo_path,color_marca,estado,plan,creado_en';

/** Administrador por cuenta: el usuario con sesión está en la tabla admins (ingreso único desde /ingresar). */
export const adminPorCuenta = cache(async () => {
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return false;
  const {
    data: { user },
  } = await (await supabaseSesion()).auth.getUser();
  if (!user) return false;
  const { data } = await db().from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  return !!data;
});

/** Administrador: por su cuenta, o con la contraseña de /admin (respaldo). */
export async function esAdmin() {
  const c = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (process.env.ADMIN_PASSWORD && c && c === (await adminToken())) return true;
  return adminPorCuenta();
}

/** Fotógrafo con sesión de Supabase Auth, o null. */
export const fotografoActual = cache(async function fotografoActual() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null;
  const {
    data: { user },
  } = await (await supabaseSesion()).auth.getUser();
  if (!user) return null;
  const { data } = await db().from('fotografos').select(FOTOGRAFO_FIELDS).eq('id', user.id).maybeSingle();
  return (data as Fotografo | null) ?? null;
});

export async function requireFotografo() {
  const f = await fotografoActual();
  if (!f) redirect('/ingresar');
  return f;
}

/**
 * Chequeo único de acceso a un evento: el admin, o el fotógrafo aprobado dueño del evento.
 * Devuelve quién entró, o null si no tiene acceso.
 */
export async function accesoEvento(eventId: string): Promise<{ admin: boolean; fotografo: Fotografo | null } | null> {
  if (await esAdmin()) return { admin: true, fotografo: await fotografoActual() };
  const f = await fotografoActual();
  if (!f || f.estado !== 'aprobado') return null;
  const { data } = await db().from('gv_events').select('fotografo_id').eq('id', eventId).maybeSingle();
  return data && data.fotografo_id === f.id ? { admin: false, fotografo: f } : null;
}

/** Igual que accesoEvento, para acciones y páginas: sin acceso, manda a ingresar. */
export async function requireAccesoEvento(eventId: string) {
  const a = await accesoEvento(eventId);
  if (!a) redirect((await esAdmin()) ? '/panel' : '/ingresar');
  return a;
}

/** Dirección del panel de un evento según quién lo mira. */
export function panelEvento(eventId: string, admin: boolean) {
  // Todo vive en la plataforma unificada; /admin/<id> queda solo para quien entra con la contraseña de respaldo
  return admin ? `/panel/eventos/${eventId}` : `/panel/eventos/${eventId}`;
}
