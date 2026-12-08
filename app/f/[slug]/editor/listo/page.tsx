import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { db } from '@/lib/server';
import { leerState } from '@/lib/mp';
import { estiloDe } from '@/lib/estilos';
import { COOKIE, licenciaVigente, sincronizar } from '@/lib/editor-venta';
import { baseDe, estudioPorSlug, waLink } from '../../datos';
import Barra from '../../Barra';
import FormPrueba from '../FormPrueba';
import { entrarParaDescargar } from '../actions';
import '../../portfolio.css';
import '../../editorial.css';

export const metadata: Metadata = { title: 'Tu editor', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Vuelta de Mercado Pago (?preapproval_id=…) y página para descargar el instalador. */
export default async function Listo({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preapproval_id?: string }>;
}) {
  const [{ slug }, { preapproval_id }] = await Promise.all([params, searchParams]);
  const e = await estudioPorSlug(slug);
  const editor = estiloDe(slug)?.editor;
  if (!e || !editor?.venta) notFound();
  const base = await baseDe(slug);
  const inicio = base || '/';
  const cookie = (await cookies()).get(COOKIE)?.value;
  const uid = cookie ? leerState(cookie) : null;

  // Engancha la suscripción a la cuenta (solo si es de este plan y no es de otra cuenta)
  let aviso: string | null = null;
  if (uid && preapproval_id && /^[\w-]{6,64}$/.test(preapproval_id)) {
    try {
      const { data: ya } = await db().from('editor_suscripciones').select('user_id').eq('mp_preapproval_id', preapproval_id).maybeSingle();
      if (!ya || ya.user_id === uid) {
        const s = await sincronizar(preapproval_id, uid);
        if (s && s.status !== 'authorized') aviso = 'Mercado Pago todavía está procesando la suscripción. En unos minutos se activa sola.';
      }
    } catch (err) {
      console.error('vuelta editor', err);
      aviso = 'No pudimos confirmar la suscripción con Mercado Pago. Si ya la hiciste, en unos minutos se activa sola.';
    }
  }

  const lic = uid ? await licenciaVigente(uid) : null;
  let descarga: string | null = null;
  if (lic?.ok) {
    const { data } = await db().storage.from('editor').createSignedUrl('instalador.zip', 600, { download: true });
    descarga = data?.signedUrl ?? null;
  }
  const vence = lic?.vence ? new Date(lic.vence).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' }) : null;
  const wa = e.whatsapp ? waLink(e.whatsapp, `¡Hola! Tengo una consulta sobre el ${editor.nombre}.`) : null;

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial">
      <Barra>
        <a href={inicio} className="pf-logo">
          {e.nombre}
        </a>
        <nav aria-label="Secciones">
          <a href={`${base}/editor`}>{editor.nombre}</a>
        </nav>
      </Barra>

      <section className="pf-sec pf-ed-listo">
        <div className="pf-sec-cab">
          <p className="pf-kicker">{editor.nombre}</p>
          <h2>{lic?.ok ? '¡Listo!' : 'Descargá tu editor'}</h2>
        </div>

        {aviso && <p className="pf-bajada pf-centro">{aviso}</p>}

        {lic?.ok ? (
          <div className="pf-ed-pasos">
            <article className="pf-ed-paso">
              <span>01</span>
              <h3>Descargá el instalador</h3>
              <p>
                {lic.estado === 'prueba' ? `Tu prueba gratis dura hasta el ${vence}.` : vence ? `Tu suscripción está al día hasta el ${vence}.` : 'Tu licencia está activa.'}
              </p>
              {descarga ? (
                <a href={descarga} className="pf-btn">
                  Descargar
                </a>
              ) : (
                <p>El instalador se está actualizando. Escribinos y te lo mandamos.</p>
              )}
            </article>
            <article className="pf-ed-paso">
              <span>02</span>
              <h3>Instalalo</h3>
              <p>Descomprimí el zip, cerrá Lightroom y hacé doble clic en INSTALAR (en Mac, instalar.command).</p>
            </article>
            <article className="pf-ed-paso">
              <span>03</span>
              <h3>Entrá con tu cuenta</h3>
              <p>Abrí Lightroom y, la primera vez, ingresá con el mismo correo y contraseña que usaste acá.</p>
            </article>
          </div>
        ) : uid && lic ? (
          <p className="pf-bajada pf-centro">
            Tu licencia venció. <a href={`${base}/editor#precio`}>Renovala desde acá</a>.
          </p>
        ) : uid ? (
          <p className="pf-bajada pf-centro">
            Todavía no vemos tu suscripción. Si recién la hiciste, recargá esta página en un minuto. Si no, <a href={`${base}/editor#precio`}>empezá la prueba gratis</a>.
          </p>
        ) : (
          <div className="pf-ed-entrar">
            <p className="pf-bajada pf-centro">Entrá con tu cuenta para descargar el instalador.</p>
            <FormPrueba accion={entrarParaDescargar.bind(null, slug)} boton="Entrar" conNombre={false} />
          </div>
        )}

        {wa && (
          <p className="pf-bajada pf-centro">
            ¿Dudas? <a href={wa} target="_blank" rel="noopener noreferrer">Escribinos por WhatsApp</a>.
          </p>
        )}
      </section>

      <footer className="pf-pie">
        <span>
          © {new Date().getFullYear()} {e.nombre}
        </span>
        <a href={`${base}/editor`}>← Volver</a>
      </footer>
    </div>
  );
}

