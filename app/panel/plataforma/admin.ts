import 'server-only';
import { redirect } from 'next/navigation';
import { esAdmin } from '@/lib/acceso';

/** Las secciones de Plataforma son solo para administradores; el resto vuelve al inicio. */
export async function soloAdmin() {
  if (!(await esAdmin())) redirect('/panel');
}
