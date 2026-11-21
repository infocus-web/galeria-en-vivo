import 'server-only';
import { randomBytes } from 'node:crypto';
import { db } from '@/lib/server';

export const TIPOS_SERVICIO = [
  'Casamiento',
  'Fiesta de 15 años',
  'Cumpleaños',
  'Evento empresarial',
  'Egresados / colegio',
  'Sesión de fotos',
  'Retrato escolar',
  'Restauración fotográfica',
  'Mural fotográfico',
] as const;

/** Lo que se completa en cada contrato. El texto de las cláusulas vive en components/contrato/Contrato.tsx. */
export type DatosContrato = {
  // Fotógrafo (copia al momento de crear el contrato, para que no cambie después)
  estudio: string;
  titular: string;
  titular_dni: string;
  titular_domicilio: string;
  jurisdiccion: string;
  // Cliente
  cliente: string;
  cliente_dni: string;
  cliente_domicilio: string;
  cliente_telefono: string;
  cliente_email: string;
  // Trabajo
  servicio: string;
  fecha: string; // AAAA-MM-DD
  lugar: string;
  hora_desde: string; // HH:MM, opcional
  hora_hasta: string;
  incluye: string;
  adicionales: string;
  hora_extra: number | null;
  galeria_en_vivo: boolean;
  // Dinero
  total: number;
  sena_pct: number;
  saldo_hasta: string; // AAAA-MM-DD
  // Otros
  ciudad_firma: string;
  particulares: string;
};

export type Contrato = {
  id: string;
  numero: string;
  codigo: string;
  datos: DatosContrato;
  estado: 'pendiente' | 'aceptado';
  aceptado_en: string | null;
  aceptado_nombre: string | null;
  aceptado_dni: string | null;
  aceptado_ip: string | null;
  autoriza_uso: boolean | null;
  creado_en: string;
};

export const CONTRATO_FIELDS =
  'id,numero,codigo,datos,estado,aceptado_en,aceptado_nombre,aceptado_dni,aceptado_ip,autoriza_uso,creado_en';

/** Código del link público: sin letras que se confundan (0/O, 1/I). */
export function nuevoCodigo() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = randomBytes(12);
  let s = '';
  for (let i = 0; i < 12; i++) s += abc[b[i] % abc.length];
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

/** Próximo número del año para el fotógrafo: 2026-0001, 2026-0002… */
export async function proximoNumero(fotografoId: string) {
  const anio = new Date().getFullYear();
  const { data } = await db()
    .from('gv_contratos')
    .select('numero')
    .eq('fotografo_id', fotografoId)
    .like('numero', `${anio}-%`)
    .order('numero', { ascending: false })
    .limit(1);
  const ultimo = data?.[0]?.numero ? Number(String(data[0].numero).split('-')[1]) : 0;
  return `${anio}-${String(ultimo + 1).padStart(4, '0')}`;
}

export async function contratosDe(fotografoId: string) {
  const { data } = await db()
    .from('gv_contratos')
    .select(CONTRATO_FIELDS)
    .eq('fotografo_id', fotografoId)
    .order('creado_en', { ascending: false });
  return (data ?? []) as Contrato[];
}

export async function contratoDe(fotografoId: string, id: string) {
  const { data } = await db().from('gv_contratos').select(CONTRATO_FIELDS).eq('id', id).eq('fotografo_id', fotografoId).maybeSingle();
  return (data as Contrato | null) ?? null;
}

export async function contratoPorCodigo(codigo: string) {
  const { data } = await db()
    .from('gv_contratos')
    .select(`${CONTRATO_FIELDS},fotografo_id`)
    .eq('codigo', codigo.toUpperCase())
    .maybeSingle();
  return (data as (Contrato & { fotografo_id: string }) | null) ?? null;
}

export const pesos = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`;

export function fechaLarga(iso: string) {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
