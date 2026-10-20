'use server';

import { revalidatePath } from 'next/cache';
import { esAdmin } from '@/lib/acceso';
import { db } from '@/lib/server';

export type EstadoComision = { error?: string; ok?: boolean } | null;

/** "10", "2,5" o "2.5" → número entre 0 y 50; null si está vacío; NaN si no es válido. */
function porcentaje(v: FormDataEntryValue | null) {
  const t = String(v ?? '').trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return /^\d{1,2}(\.\d{1,2})?$/.test(t) && n >= 0 && n <= 50 ? n : NaN;
}

/** Porcentajes de cada plan (se aplican a las ventas nuevas). */
export async function guardarPlanes(_: EstadoComision, f: FormData): Promise<EstadoComision> {
  if (!(await esAdmin())) return { error: 'Solo para administradores.' };
  const gratis = porcentaje(f.get('gratis'));
  const pro = porcentaje(f.get('pro'));
  if (gratis === null || pro === null || Number.isNaN(gratis) || Number.isNaN(pro))
    return { error: 'Poné un porcentaje entre 0 y 50 en los dos planes (por ejemplo 10 o 2,5).' };
  const { error } = await db()
    .from('config_plataforma')
    .update({ comision_gratis_pct: gratis, comision_pro_pct: pro, actualizado_en: new Date().toISOString() })
    .eq('id', 1);
  if (error) return { error: 'No se pudo guardar. Probá de nuevo.' };
  revalidatePath('/panel/plataforma/comisiones');
  revalidatePath('/panel/plataforma');
  return { ok: true };
}

/** Comisión especial de un fotógrafo. Vacío = vuelve a usar la de su plan. */
export async function guardarComisionFotografo(_: EstadoComision, f: FormData): Promise<EstadoComision> {
  if (!(await esAdmin())) return { error: 'Solo para administradores.' };
  const id = String(f.get('id') ?? '');
  const pct = porcentaje(f.get('pct'));
  if (Number.isNaN(pct)) return { error: 'Entre 0 y 50, o vacío.' };
  const { error } = await db().from('fotografos').update({ comision_pct: pct }).eq('id', id);
  if (error) return { error: 'No se pudo guardar.' };
  revalidatePath('/panel/plataforma/comisiones');
  return { ok: true };
}
