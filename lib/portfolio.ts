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
  trabajo_id: string | null;
};

export type Trabajo = {
  id: string;
  slug: string;
  titulo: string;
  categoria: Categoria;
  lugar: string | null;
  fecha: string | null;
  descripcion: string | null;
  posicion: number;
};

export type Servicio = { id: string; titulo: string; descripcion: string | null; incluye: string | null; posicion: number };
export type Opinion = { id: string; nombre: string; evento: string | null; texto: string; posicion: number };
export type Consulta = {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  servicio: string | null;
  fecha_evento: string | null;
  mensaje: string | null;
  leida: boolean;
  creado_en: string;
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
    .select('id,categoria,thumb_path,web_path,width,height,posicion,trabajo_id')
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

export async function trabajosDe(fotografoId: string) {
  const { data } = await db()
    .from('gv_trabajos')
    .select('id,slug,titulo,categoria,lugar,fecha,descripcion,posicion')
    .eq('fotografo_id', fotografoId)
    .order('posicion', { ascending: false })
    .order('creado_en', { ascending: false });
  return (data ?? []) as Trabajo[];
}

export async function serviciosDe(fotografoId: string) {
  const { data } = await db()
    .from('gv_servicios')
    .select('id,titulo,descripcion,incluye,posicion')
    .eq('fotografo_id', fotografoId)
    .order('posicion')
    .order('creado_en');
  return (data ?? []) as Servicio[];
}

export async function opinionesDe(fotografoId: string) {
  const { data } = await db()
    .from('gv_opiniones')
    .select('id,nombre,evento,texto,posicion')
    .eq('fotografo_id', fotografoId)
    .order('posicion')
    .order('creado_en');
  return (data ?? []) as Opinion[];
}

export async function consultasDe(fotografoId: string) {
  const { data } = await db()
    .from('gv_consultas')
    .select('id,nombre,email,telefono,servicio,fecha_evento,mensaje,leida,creado_en')
    .eq('fotografo_id', fotografoId)
    .order('creado_en', { ascending: false })
    .limit(200);
  return (data ?? []) as Consulta[];
}

/** Link del trabajo a partir del título: «Fiesta de 15 de Belén» → fiesta-de-15-de-belen */
export function slugTrabajo(titulo: string) {
  return (
    titulo
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'trabajo'
  );
}

/** Servicios sugeridos para empezar (sin precios). */
export const SERVICIOS_SUGERIDOS: Omit<Servicio, 'id' | 'posicion'>[] = [
  {
    titulo: 'Eventos y fiestas',
    descripcion: 'Casamientos, 15 años, cumpleaños y eventos de empresa. Cubro cada momento de forma natural, sin interrumpir la fiesta.',
    incluye: 'Cobertura completa del evento\nGalería en vivo con QR para los invitados\nFotos editadas en alta resolución\nEntrega en 15 días hábiles',
  },
  {
    titulo: 'Retratos y sesiones',
    descripcion: 'Sesiones individuales, de pareja, familiares o de embarazo, en exteriores o en estudio.',
    incluye: 'Asesoramiento previo de vestuario y lugar\nSesión de 1 a 2 horas\nSelección de fotos editadas\nGalería online para descargar',
  },
  {
    titulo: 'Retrato escolar',
    descripcion: 'Fotos de grupo, individuales y de egresados para jardines, escuelas y colegios.',
    incluye: 'Organización del día de fotos con la institución\nFotos individuales y grupales\nVenta online para las familias\nImpresiones en laboratorio profesional',
  },
  {
    titulo: 'Restauración y murales',
    descripcion: 'Recupero fotos antiguas o dañadas e imprimo murales y cuadros listos para colgar.',
    incluye: 'Escaneo en alta resolución\nRestauración digital artesanal\nImpresión fine art\nMontaje e instalación de murales',
  },
];
