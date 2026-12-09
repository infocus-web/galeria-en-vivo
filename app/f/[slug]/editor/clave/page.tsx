import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { estiloDe } from '@/lib/estilos';
import { baseDe, estudioPorSlug } from '../../datos';
import { guardarClave, pedirClave } from './acciones';
import { FormNueva, FormPedir } from './Formularios';
import '../../portfolio.css';
import '../../editorial.css';
import '../../afterraw.css';

export const metadata: Metadata = { title: 'Contraseña', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** afterraw.app/clave: pedir el email para cambiar la contraseña, o (con ?t=) elegir la nueva. */
export default async function Clave({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string }> }) {
  const [{ slug }, { t }] = await Promise.all([params, searchParams]);
  const editor = estiloDe(slug)?.editor;
  if (!editor?.venta || !(await estudioPorSlug(slug))) notFound();
  const base = await baseDe(slug);

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial" data-marca="afterraw">
      <section className="pf-sec pf-ed-listo">
        <div className="pf-sec-cab">
          <p className="pf-kicker">{editor.nombre}</p>
          <h2>{t ? 'Elegí tu contraseña nueva' : '¿Olvidaste tu contraseña?'}</h2>
        </div>
        {!t && (
          <p style={{ maxWidth: 520, margin: '0 auto 24px', textAlign: 'center', lineHeight: 1.7 }}>
            Escribí el email de tu cuenta y te mandamos un enlace para elegir una nueva.
          </p>
        )}
        <div style={{ maxWidth: 460, margin: '0 auto' }}>
          {t ? <FormNueva accion={guardarClave.bind(null, t)} volver={`${base}/editor/listo`} /> : <FormPedir accion={pedirClave} />}
        </div>
      </section>
    </div>
  );
}
