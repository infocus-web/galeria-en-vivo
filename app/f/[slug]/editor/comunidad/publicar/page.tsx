import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { estiloDe } from '@/lib/estilos';
import { miembroActual, rutaComunidad } from '@/lib/comunidad';
import { baseDe, estudioPorSlug } from '../../../datos';
import Cabecera from '../Cabecera';
import { FormPublicar } from '../Formularios';
import '../../../portfolio.css';
import '../../../editorial.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Publicar en la comunidad', robots: { index: false } };

export default async function Publicar({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const editor = estiloDe(slug)?.editor;
  if (!editor?.venta || !(await estudioPorSlug(slug))) notFound();
  const base = await baseDe(slug);
  const c = rutaComunidad(base);
  const yo = await miembroActual();
  if (!yo) redirect(`${c}/entrar?volver=${encodeURIComponent(`${c}/publicar`)}`);

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial">
      <Cabecera base={base} nombre={yo.nombre} conectado />
      <section className="pf-sec pf-cm pf-cm-angosto">
        <div className="pf-sec-cab">
          <p className="pf-kicker">Comunidad {editor.nombre}</p>
          <h2>Publicar</h2>
        </div>
        {yo.vigente ? (
          <FormPublicar base={base} nombre={yo.nombre} />
        ) : (
          <p className="pf-ed-aviso">
            Tu {editor.nombre} está vencido. Para publicar, renová tu suscripción en <a href={base ? `${base}/editor#precio` : '/#precio'}>la página de {editor.nombre}</a>.
          </p>
        )}
      </section>
    </div>
  );
}
