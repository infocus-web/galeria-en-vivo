'use server';

import { revalidatePath } from 'next/cache';
import { requireFotografo } from '@/lib/acceso';
import { db } from '@/lib/server';
import { normalizarCodigo } from '@/lib/tokensSubida';

export type EstadoVinculo = { error?: string; equipo?: string | null } | null;

/** El fotógrafo aprueba el código que le muestra el programa en la notebook. */
export async function aprobarVinculo(_: EstadoVinculo, f: FormData): Promise<EstadoVinculo> {
  const yo = await requireFotografo();
  if (yo.estado !== 'aprobado') return { error: 'Tu cuenta todavía no está habilitada para subir fotos.' };
  const codigo = normalizarCodigo(String(f.get('codigo') ?? ''));
  if (!codigo) return { error: 'El código tiene 8 letras y números, como ABCD-2345.' };

  const sb = db();
  const { data: v } = await sb
    .from('gv_upload_vinculos')
    .select('id,equipo,fotografo_id,expira_en')
    .eq('codigo', codigo)
    .maybeSingle();
  if (!v) return { error: 'Ese código no existe. Revisalo en la notebook (o cerrá el programa y abrilo de nuevo).' };
  if (v.fotografo_id === yo.id) return { equipo: v.equipo };
  if (v.fotografo_id || new Date(v.expira_en).getTime() < Date.now())
    return { error: 'Ese código ya venció. Cerrá el programa y abrilo de nuevo para que te dé uno nuevo.' };

  // Solo si nadie lo tomó antes
  const { data: ok } = await sb
    .from('gv_upload_vinculos')
    .update({ fotografo_id: yo.id })
    .eq('id', v.id)
    .is('fotografo_id', null)
    .select('id');
  if (!ok?.length) return { error: 'Ese código ya se usó. Cerrá el programa y abrilo de nuevo.' };
  revalidatePath('/panel/vincular');
  return { equipo: v.equipo };
}

/** Corta el acceso de una notebook: el programa tendrá que volver a vincularse. */
export async function desvincular(f: FormData) {
  const yo = await requireFotografo();
  await db()
    .from('gv_upload_tokens')
    .update({ revocado_en: new Date().toISOString() })
    .eq('id', String(f.get('id') ?? ''))
    .eq('fotografo_id', yo.id)
    .is('revocado_en', null);
  revalidatePath('/panel/vincular');
}
