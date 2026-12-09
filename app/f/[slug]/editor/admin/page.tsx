import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { adminPorCuenta } from '@/lib/acceso';
import { estiloDe } from '@/lib/estilos';
import Licencias from '@/components/after-raw/Licencias';
import { FormEntrar } from '@/components/after-raw/FormRegalo';
import { salirAdmin } from '@/components/after-raw/acciones';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

/** afterraw.app/admin: licencias y regalos del editor, con ingreso propio (solo cuentas de administrador). */
export default async function AdminEditor({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const editor = estiloDe(slug)?.editor;
  if (!editor?.venta) notFound();
  const admin = await adminPorCuenta();

  return (
    <main className="pn ar-admin" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>{editor.nombre}</h1>
          <p className="app-bajada">
            {admin
              ? 'Quién usa el programa y hasta cuándo. Desde acá podés regalarlo sin pasar por Mercado Pago.'
              : 'Entrá con tu cuenta de administrador.'}
          </p>
        </div>
        {admin && (
          <form action={salirAdmin}>
            <button className="btn ghost">Salir</button>
          </form>
        )}
      </div>
      {admin ? (
        <Licencias />
      ) : (
        <section className="pn-card cm-sec">
          <FormEntrar />
        </section>
      )}
    </main>
  );
}
