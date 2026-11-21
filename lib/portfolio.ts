import 'server-only';
import { db } from '@/lib/server';

export const CATEGORIAS = [
  { id: 'eventos', nombre: 'Eventos y fiestas' },
  { id: 'retratos', nombre: 'Retratos y sesiones' },
  { id: 'escolar', nombre: 'Retrato escolar' },
  { id: 'restauracion', nombre: 'Restauración y murales' },
] as const;

export type Categoria = (typeof CATEGORIAS)[number]['id'];
export const esCategoria = (c: string): c is Categoria => CATEGORIAS.some((x) => x.id === c);

export type FotoPortfolio = {
  id: string;
  categoria: Categoria;
  thumb_path: string;
  web_path: string;
  width: number;
  height: number;
  posicion: number;
};

export type EstudioExtra = {
  bio: string | null;
  titular: string | null;
  dni: string | null;
  domicilio: string | null;
  jurisdiccion: string | null;
};

export async function fotosPortfolio(fotografoId: string) {
  const { data } = await db()
    .from('gv_portfolio')
    .select('id,categoria,thumb_path,web_path,width,height,posicion')
    .eq('fotografo_id', fotografoId)
    .order('posicion', { ascending: false })
    .order('creado_en', { ascending: false });
  return (data ?? []) as FotoPortfolio[];
}

export async function estudioExtra(fotografoId: string): Promise<EstudioExtra> {
  const { data } = await db()
    .from('gv_estudio_extra')
    .select('bio,titular,dni,domicilio,jurisdiccion')
    .eq('fotografo_id', fotografoId)
    .maybeSingle();
  return (data as EstudioExtra | null) ?? { bio: null, titular: null, dni: null, domicilio: null, jurisdiccion: null };
}
