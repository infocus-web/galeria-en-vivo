'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireFotografo } from '@/lib/acceso';
import { db } from '@/lib/server';
import { estudioExtra } from '@/lib/portfolio';
import { contratoDe, nuevoCodigo, proximoNumero, type DatosContrato } from '@/lib/contratos';

export type Estado = { error?: string; ok?: boolean } | null;

const t = (f: FormData, k: string, max = 300) => String(f.get(k) ?? '').trim().slice(0, max);
const num = (f: FormData, k: string) => {
  const v = Number(String(f.get(k) ?? '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : NaN;
};

/** Titular que firma los contratos (se guarda una vez y se copia en cada contrato nuevo). */
export async function guardarTitular(_: Estado, f: FormData): Promise<Estado> {
  const yo = await requireFotografo();
  const titular = t(f, 'titular', 120);
  if (!titular) return { error: 'Poné el nombre y apellido de quien firma.' };
  const { error } = await db()
    .from('gv_estudio_extra')
    .upsert(
      {
        fotografo_id: yo.id,
        titular,
        dni: t(f, 'dni', 20) || null,
        domicilio: t(f, 'domicilio', 200) || null,
        jurisdiccion: t(f, 'jurisdiccion', 120) || null,
        actualizado_en: new Date().toISOString(),
      },
      { onConflict: 'fotografo_id' },
    );
  if (error) return { error: 'No se pudo guardar. Probá de nuevo.' };
  revalidatePath('/panel/contratos');
  return { ok: true };
}

export async function crearContrato(_: Estado, f: FormData): Promise<Estado> {
  const yo = await requireFotografo();
  const extra = await estudioExtra(yo.id);
  if (!extra.titular) return { error: 'Primero completá tus datos para los contratos (arriba de todo).' };

  const total = num(f, 'total');
  const sena = num(f, 'sena_pct');
  const horaExtra = String(f.get('hora_extra') ?? '').trim() ? num(f, 'hora_extra') : null;
  const servicio = t(f, 'servicio') === 'Otro' ? t(f, 'servicio_otro', 80) : t(f, 'servicio', 80);

  if (!t(f, 'cliente')) return { error: 'Falta el nombre del cliente.' };
  if (!servicio) return { error: 'Elegí o escribí el tipo de servicio.' };
  if (!(total > 0)) return { error: 'Revisá el valor total: tiene que ser un número mayor a cero.' };
  if (!(sena >= 0 && sena <= 100)) return { error: 'La seña tiene que ser un porcentaje entre 0 y 100.' };
  if (horaExtra !== null && !(horaExtra >= 0)) return { error: 'Revisá el valor de la hora extra.' };
  const email = t(f, 'cliente_email', 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'El correo del cliente no parece válido.' };

  const datos: DatosContrato = {
    estudio: yo.nombre,
    titular: extra.titular,
    titular_dni: extra.dni ?? '',
    titular_domicilio: extra.domicilio ?? '',
    jurisdiccion: extra.jurisdiccion ?? '',
    cliente: t(f, 'cliente', 120),
    cliente_dni: t(f, 'cliente_dni', 20),
    cliente_domicilio: t(f, 'cliente_domicilio', 200),
    cliente_telefono: t(f, 'cliente_telefono', 40),
    cliente_email: email,
    servicio,
    fecha: t(f, 'fecha', 10),
    lugar: t(f, 'lugar', 200),
    hora_desde: t(f, 'hora_desde', 5),
    hora_hasta: t(f, 'hora_hasta', 5),
    incluye: t(f, 'incluye', 1000),
    adicionales: t(f, 'adicionales', 1000),
    hora_extra: horaExtra,
    galeria_en_vivo: f.get('galeria_en_vivo') === 'on',
    total: Math.round(total),
    sena_pct: Math.round(sena),
    saldo_hasta: t(f, 'saldo_hasta', 10),
    ciudad_firma: t(f, 'ciudad_firma', 80) || extra.jurisdiccion || '',
    particulares: t(f, 'particulares', 3000),
  };

  // Número correlativo: si dos se crean a la vez, reintenta con el siguiente
  for (let intento = 0; intento < 3; intento++) {
    const { data, error } = await db()
      .from('gv_contratos')
      .insert({ fotografo_id: yo.id, numero: await proximoNumero(yo.id), codigo: nuevoCodigo(), datos })
      .select('id')
      .single();
    if (!error && data) {
      revalidatePath('/panel/contratos');
      redirect(`/panel/contratos/${data.id}`);
    }
    if (error?.code !== '23505') return { error: 'No se pudo crear el contrato. Probá de nuevo.' };
  }
  return { error: 'No se pudo crear el contrato. Probá de nuevo.' };
}

/** Solo se borran los pendientes: un contrato aceptado es un registro y se conserva. */
export async function borrarContrato(id: string) {
  const yo = await requireFotografo();
  const c = await contratoDe(yo.id, id);
  if (!c || c.estado === 'aceptado') return;
  await db().from('gv_contratos').delete().eq('id', id).eq('fotografo_id', yo.id).eq('estado', 'pendiente');
  revalidatePath('/panel/contratos');
  redirect('/panel/contratos');
}
