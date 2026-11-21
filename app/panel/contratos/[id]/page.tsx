import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireFotografo } from '@/lib/acceso';
import { publicUrl, siteUrl } from '@/lib/server';
import { contratoDe } from '@/lib/contratos';
import Contrato from '@/components/contrato/Contrato';
import Compartir from './Compartir';
import '../contratos.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contrato · Fotos en vivo' };

export default async function VerContrato({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await requireFotografo();
  const c = /^[0-9a-f-]{36}$/.test(id) ? await contratoDe(f.id, id) : null;
  if (!c) notFound();
  const link = `${siteUrl()}/contrato/${c.codigo}`;
  const primerNombre = c.datos.cliente.split(' ')[0];
  const mensaje = `Hola ${primerNombre}! Te paso el contrato N.º ${c.numero} de ${c.datos.estudio} por ${c.datos.servicio.toLowerCase()}. Podés leerlo y aceptarlo acá: ${link}`;

  return (
    <main className="pn cto-pagina" data-theme="oscuro">
      <div className="pn-top no-imprimir">
        <div>
          <Link href="/panel/contratos" className="app-bajada">
            ← Contratos
          </Link>
          <h1>
            {c.datos.cliente} <span className="app-bajada">· N.º {c.numero}</span>
          </h1>
          <p className="app-bajada">
            {c.estado === 'aceptado'
              ? `Aceptado el ${new Date(c.aceptado_en!).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'long', timeStyle: 'short' })} h. ${c.autoriza_uso ? 'Autorizó usar las fotos en tu portfolio.' : 'No autorizó usar las fotos en tu portfolio.'}`
              : 'Mandale el link al cliente: lo lee desde el celular y lo acepta con su nombre y DNI.'}
          </p>
        </div>
      </div>

      <Compartir
        id={c.id}
        link={link}
        mensaje={mensaje}
        telefono={c.datos.cliente_telefono}
        email={c.datos.cliente_email}
        asunto={`Contrato N.º ${c.numero} · ${c.datos.estudio}`}
        pendiente={c.estado === 'pendiente'}
      />

      <Contrato c={c} logo={f.logo_path ? publicUrl(f.logo_path) : null} sitio={siteUrl().replace(/^https?:\/\//, '')} />
    </main>
  );
}
