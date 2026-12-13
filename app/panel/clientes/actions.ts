'use server';

import { revalidatePath } from 'next/cache';
import { requireFotografo } from '@/lib/acceso';
import { hashClientPass } from '@/lib/client';
import { db } from '@/lib/server';

/**
 * 13/12/2026 (Pablo): cuentas de los clientes. Un cliente ve juntos los eventos que tienen el mismo usuario y la
 * misma clave. La clave se guarda cifrada con el id de cada evento, así que no se puede leer ni comparar: se puede
 * probar una clave contra sus eventos o poner la misma en todos.
 */

type Resultado = { error: string | null; coinciden?: string[]; listo?: number };

/** Eventos del fotógrafo con ese usuario (sin distinguir mayúsculas, igual que el ingreso del cliente). */
async function eventosDe(usuario: string) {
  const f = await requireFotografo();
  const u = usuario.trim().toLowerCase();
  if (!u) return [];
  const { data } = await db().from('gv_events').select('id,client_user,client_pass_hash').eq('fotografo_id', f.id).not('client_user', 'is', null);
  return (data ?? []).filter((e) => String(e.client_user).trim().toLowerCase() === u) as { id: string; client_pass_hash: string | null }[];
}

/** Con qué eventos de ese cliente entra esta clave. */
export async function probarClave(usuario: string, clave: string): Promise<Resultado> {
  if (!clave) return { error: 'Escribí la clave que querés probar.' };
  const evs = await eventosDe(usuario);
  return { error: null, coinciden: evs.filter((e) => e.client_pass_hash === hashClientPass(clave, e.id)).map((e) => e.id) };
}

/** Pone la misma clave (y el mismo usuario) en todos los eventos del cliente. */
export async function igualarClave(usuario: string, clave: string): Promise<Resultado> {
  const c = clave.trim();
  if (c.length < 4) return { error: 'La clave tiene que tener al menos 4 caracteres.' };
  const evs = await eventosDe(usuario);
  if (!evs.length) return { error: 'No se encontraron eventos de este cliente.' };
  const sb = db();
  for (const e of evs) {
    const { error } = await sb.from('gv_events').update({ client_user: usuario.trim(), client_pass_hash: hashClientPass(c, e.id) }).eq('id', e.id);
    if (error) return { error: 'No se pudo guardar la clave en todos los eventos. Probá de nuevo.' };
  }
  revalidatePath('/panel/clientes');
  return { error: null, listo: evs.length };
}
