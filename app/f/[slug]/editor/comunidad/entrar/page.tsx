import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { estiloDe } from '@/lib/estilos';
import { miembroActual, rutaComunidad } from '@/lib/comunidad';
import { baseDe, estudioPorSlug } from '../../../datos';
import Cabecera from '../Cabecera';
import { FormEntrar } from '../Formularios';
import '../../../portfolio.css';
import '../../../editorial.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Entrar a la comunidad', robots: { index: false } };

export default async function Entrar({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ volver?: string }> }) {
  const [{ slug }, { volver }] = await Promise.all([params, searchParams]);
  const editor = estiloDe(slug)?.editor;
  if (!editor?.venta || !(await estudioPorSlug(slug))) notFound();
  const base = await baseDe(slug);
  const c = rutaComunidad(base);
  if (await miembroActual()) redirect(volver?.startsWith('/') ? volver : c);

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial">
      <Cabecera base={base} nombre="" conectado={false} />
      <section className="pf-sec pf-cm pf-cm-angosto">
        <div className="pf-sec-cab">
          <p className="pf-kicker">Comunidad {editor.nombre}</p>
          <h2>Entrar</h2>
        </div>
        <FormEntrar base={base} volver={volver?.startsWith('/') && !volver.startsWith('//') ? volver : c} />
        <p className="pf-cm-nota pf-centro">
          ¿Todavía no usás {editor.nombre}? <a href={base ? `${base}/editor#precio` : '/#precio'}>Probalo {editor.venta.diasPrueba} días gratis</a>.
        </p>
      </section>
    </div>
  );
}
