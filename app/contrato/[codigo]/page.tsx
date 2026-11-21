import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db, publicUrl, siteUrl } from '@/lib/server';
import { contratoPorCodigo } from '@/lib/contratos';
import Contrato from '@/components/contrato/Contrato';
import Aceptar from './Aceptar';
import BotonPDF from '@/components/contrato/BotonPDF';
import './aceptar.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contrato de servicios fotográficos', robots: { index: false, follow: false } };

export default async function ContratoPublico({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const c = /^[A-Za-z0-9-]{10,20}$/.test(codigo) ? await contratoPorCodigo(codigo) : null;
  if (!c) notFound();
  const { data: f } = await db().from('fotografos').select('logo_path').eq('id', c.fotografo_id).maybeSingle();
  const logo = f?.logo_path ? publicUrl(f.logo_path as string) : null;

  return (
    <main className="cto-pagina" style={{ minHeight: '100vh', background: '#141414' }}>
      <div className="cto-barra">
        <p style={{ color: '#cfc7b8', fontSize: 14, margin: 0 }}>
          {c.estado === 'aceptado' ? (
            <>Este contrato ya fue aceptado. Podés guardarlo como PDF.</>
          ) : (
            <>
              <b style={{ color: '#f4f4f5' }}>{c.datos.estudio}</b> te envió este contrato. Leelo y aceptalo al final de la página.
            </>
          )}
        </p>
        {c.estado === 'aceptado' && <BotonPDF />}
      </div>

      <Contrato c={c} logo={logo} sitio={siteUrl().replace(/^https?:\/\//, '')} />

      {c.estado === 'pendiente' && <Aceptar codigo={c.codigo} cliente={c.datos.cliente} />}
    </main>
  );
}
