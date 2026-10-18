import type { Metadata } from 'next';
import Marco from '../cuenta/Marco';
import { FormIngreso } from '../cuenta/Formularios';

export const metadata: Metadata = { title: 'Ingresar · Fotos en vivo' };

export default async function Ingresar({ searchParams }: { searchParams: Promise<{ error?: string; volver?: string }> }) {
  const { error, volver } = await searchParams;
  const vincular = volver?.startsWith('/panel/vincular');
  return (
    <Marco titulo="Ingresar" bajada={vincular ? 'Ingresá para vincular el programa de subida.' : 'Tu panel de eventos.'}>
      <FormIngreso linkVencido={error === 'link'} volver={volver} />
    </Marco>
  );
}
