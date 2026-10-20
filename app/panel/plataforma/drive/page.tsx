import type { Metadata } from 'next';
import DriveAdmin from '@/components/admin/DriveAdmin';
import { estadoDrive } from '@/lib/drive';
import { hdPendientesDeMover } from '@/lib/hd';
import { soloAdmin } from '../admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Google Drive · Fotos en vivo' };

export default async function Drive({ searchParams }: { searchParams: Promise<{ drive?: string }> }) {
  await soloAdmin();
  const [{ drive: aviso }, drive, pendientes] = await Promise.all([searchParams, estadoDrive(), hdPendientesDeMover()]);
  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Google Drive</h1>
          <p className="app-bajada">Dónde se guardan las fotos en alta de los eventos en venta.</p>
        </div>
      </div>
      <section className="pn-card">
        <DriveAdmin conectado={drive.conectado} cuenta={drive.conectado ? drive.cuenta : null} pendientes={pendientes} aviso={aviso ?? null} />
      </section>
    </main>
  );
}
