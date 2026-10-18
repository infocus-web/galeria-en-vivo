import type { Metadata } from 'next';
import Marco from '../cuenta/Marco';
import { FormIngreso } from '../cuenta/Formularios';

export const metadata: Metadata = { title: 'Ingresar · Fotos en vivo' };

export default async function Ingresar({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <Marco titulo="Ingresar" bajada="Tu panel de eventos.">
      <FormIngreso linkVencido={error === 'link'} />
    </Marco>
  );
}
