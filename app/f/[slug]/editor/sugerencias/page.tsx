import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { estiloDe } from '@/lib/estilos';
import { baseDe, estudioPorSlug } from '../../datos';
import { enviarSugerencia } from './acciones';
import { FormSugerencia } from './Formulario';
import '../../portfolio.css';
import '../../editorial.css';
import '../../afterraw.css';

export const metadata: Metadata = { title: 'Sugerencias' };
export const dynamic = 'force-dynamic';

/** afterraw.app/sugerencias: los usuarios proponen mejoras o avisan de problemas (también desde el menú del plugin). */
export default async function Sugerencias({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ de?: string }> }) {
  const [{ slug }, { de }] = await Promise.all([params, searchParams]);
  const editor = estiloDe(slug)?.editor;
  if (!editor?.venta || !(await estudioPorSlug(slug))) notFound();
  const base = await baseDe(slug);

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial" data-marca="afterraw">
      <section className="pf-sec pf-ed-listo">
        <div className="pf-sec-cab">
          <p className="pf-kicker">{editor.nombre}</p>
          <h2>¿Qué mejorarías?</h2>
        </div>
        <p style={{ maxWidth: 560, margin: '0 auto 24px', textAlign: 'center', lineHeight: 1.7 }}>
          Contanos una idea, algo que te gustaría que haga o un problema que encontraste. Leemos todo y las mejores ideas llegan en las próximas versiones.
        </p>
        <div style={{ maxWidth: 520, margin: '0 auto' }}>
          <FormSugerencia accion={enviarSugerencia} origen={de === 'plugin' ? 'plugin' : 'web'} />
        </div>
        <p style={{ textAlign: 'center', marginTop: 32 }}>
          <a href={`${base}/editor`}>← Volver a {editor.nombre}</a>
        </p>
      </section>
    </div>
  );
}
