import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireFotografo } from '@/lib/acceso';
import { estudioExtra } from '@/lib/portfolio';
import { TIPOS_SERVICIO } from '@/lib/contratos';
import FormContrato from './FormContrato';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Nuevo contrato · Fotos en vivo' };

export default async function NuevoContrato() {
  const f = await requireFotografo();
  const extra = await estudioExtra(f.id);
  if (!extra.titular) redirect('/panel/contratos');

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <Link href="/panel/contratos" className="app-bajada">
            ← Contratos
          </Link>
          <h1>Nuevo contrato</h1>
          <p className="app-bajada">Completá lo del cliente y del trabajo. Las cláusulas se arman solas.</p>
        </div>
      </div>
      <FormContrato tipos={[...TIPOS_SERVICIO]} ciudad={extra.jurisdiccion ?? ''} />
    </main>
  );
}
