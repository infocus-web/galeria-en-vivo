import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { estiloDe } from '@/lib/estilos';
import { estudioPorSlug } from '../../datos';
import '../../portfolio.css';
import '../../editorial.css';
import '../../afterraw.css';

export const metadata: Metadata = { title: 'Confirmar cuenta', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Enlace del email de confirmación (afterraw.app/confirmar?t=…): activa la cuenta. */
export default async function Confirmar({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string; k?: string }> }) {
  const [{ slug }, { t, k }] = await Promise.all([params, searchParams]);
  const editor = estiloDe(slug)?.editor;
  if (!editor || !(await estudioPorSlug(slug))) notFound();

  let ok = false;
  if (t && /^[\w-]{10,200}$/.test(t)) {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { error } = await sb.auth.verifyOtp({ token_hash: t, type: k === 'm' ? 'magiclink' : 'signup' });
    ok = !error;
  }

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial" data-marca="afterraw">
      <section className="pf-sec pf-ed-listo">
        <div className="pf-sec-cab">
          <p className="pf-kicker">{editor.nombre}</p>
          <h2>{ok ? '¡Cuenta confirmada!' : 'Este enlace ya no sirve'}</h2>
        </div>
        <p style={{ maxWidth: 560, margin: '0 auto', textAlign: 'center', lineHeight: 1.7 }}>
          {ok
            ? 'Listo. Volvé a Lightroom, tocá «Ya tengo cuenta» e iniciá sesión con tu email y tu contraseña. Tus primeros 14 días son gratis.'
            : 'Puede que ya hayas confirmado la cuenta (probá iniciar sesión en Lightroom) o que el enlace haya vencido. Si no podés entrar, creá la cuenta de nuevo desde el programa.'}
        </p>
      </section>
    </div>
  );
}
