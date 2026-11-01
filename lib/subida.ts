import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { type EventRow } from '@/lib/server';
import { accesoEvento } from '@/lib/acceso';

/**
 * Permisos de las rutas de subida (/api/upload y /api/upload/original).
 * El script de la notebook se autentica con la contraseña del panel: no necesita claves de Supabase.
 */
export async function esAdminOScript(req: Request) {
  const pass = process.env.ADMIN_PASSWORD || '';
  // Desde el panel admin (sesión iniciada) o desde el script con la contraseña
  const c = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (pass && c && c === (await adminToken())) return true;
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!pass || !got) return false;
  const a = Buffer.from(pass);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Admin o script con la contraseña, o el fotógrafo dueño del evento (subida web desde su panel). */
export async function autorizadoSubida(req: Request, ev: EventRow) {
  return (await esAdminOScript(req)) || !!(await accesoEvento(ev.id));
}

export const sinPermiso = () => NextResponse.json({ error: 'Contraseña incorrecta' }, { status: 401 });
export const eventoNoExiste = (slug: string) => NextResponse.json({ error: `No existe el evento "${slug}"` }, { status: 404 });
