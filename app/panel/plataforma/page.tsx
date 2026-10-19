import type { Metadata } from 'next';
import ListaFotografos from '@/components/admin/ListaFotografos';
import { soloAdmin } from './admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Fotógrafos · Fotos en vivo' };

export default async function Fotografos() {
  await soloAdmin();
  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Fotógrafos</h1>
          <p className="app-bajada">Aprobá las cuentas nuevas, mirá cómo ve cada uno su panel y manejá los planes.</p>
        </div>
      </div>
      <ListaFotografos verBase="/panel/plataforma/fotografos" />
    </main>
  );
}
