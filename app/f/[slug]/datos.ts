import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { db } from '@/lib/server';
import { dominioDeSlug, esDominioEditor, slugDeHost } from '@/lib/dominios';

export type Estudio = { id: string; nombre: string; slug: string; whatsapp: string | null; instagram: string | null; logo_path: string | null };

export const estudioPorSlug = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const { data } = await db()
    .from('fotografos')
    .select('id,nombre,slug,whatsapp,instagram,logo_path,estado')
    .eq('slug', slug)
    .maybeSingle();
  return data && data.estado !== 'suspendido' ? (data as Estudio) : null;
});

/** Prefijo de los links internos: vacío en el dominio propio (pabloalderete.com/t/…), /f/<link> en fotosenvivo.com. */
export async function baseDe(slug: string) {
  return slugDeHost((await headers()).get('host')) === slug ? '' : `/f/${slug}`;
}

/** Link a la portada del portfolio. En el dominio propio del editor (afterraw.app) va al dominio del portfolio. */
export async function inicioDe(slug: string) {
  const host = (await headers()).get('host');
  if (esDominioEditor(host)) {
    const portfolio = dominioDeSlug(slug);
    return portfolio ? `https://${portfolio}/` : `/f/${slug}`;
  }
  return slugDeHost(host) === slug ? '/' : `/f/${slug}`;
}

export function waLink(numero: string, texto = '¡Hola! Vi tu web y quería consultarte por un trabajo.') {
  let d = numero.replace(/\D/g, '');
  if (!d.startsWith('54')) d = `549${d.replace(/^0/, '')}`;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}
