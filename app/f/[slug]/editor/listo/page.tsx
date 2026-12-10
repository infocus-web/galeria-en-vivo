import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { db } from '@/lib/server';
import { leerState } from '@/lib/mp';
import { estiloDe } from '@/lib/estilos';
import { COOKIE, licenciaVigente, sincronizar } from '@/lib/editor-venta';
import { baseDe, estudioPorSlug, inicioDe, waLink } from '../../datos';
import Barra from '../../Barra';
import FormPrueba from '../FormPrueba';
import { activarPrueba, entrarParaDescargar, suscribirSinPrueba } from '../actions';
import '../../portfolio.css';
import '../../editorial.css';
import '../../afterraw.css';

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
  const inicio = await inicioDe(slug);
  const cookie = (await cookies()).get(COOKIE)?.value;
  const uid = cookie ? leerState(cookie) : null;

  // Engancha la suscripción a la cuenta (solo si es de este plan y no es de otra cuenta)
  let aviso: string | null = null;
  let repetida = false;
  if (uid && preapproval_id && /^[\w-]{6,64}$/.test(preapproval_id)) {
    try {
      const { data: ya } = await db().from('editor_suscripciones').select('user_id').eq('mp_preapproval_id', preapproval_id).maybeSingle();
      if (!ya || ya.user_id === uid) {
        const s = await sincronizar(preapproval_id, uid);
        if (s?.pruebaRepetida) repetida = true;
        else if (s && s.status !== 'authorized') aviso = 'Mercado Pago todavía está procesando la suscripción. En unos minutos se activa sola.';
      }
    } catch (err) {
      console.error('vuelta editor', err);
      aviso = 'No pudimos confirmar la suscripción con Mercado Pago. Si ya la hiciste, en unos minutos se activa sola.';
    }
  }

  const lic = uid ? await licenciaVigente(uid) : null;
  // instaladores en el bucket privado "editor"; el link vale 10 minutos
  const descargas: { sistema: string; url: string }[] = [];
  if (lic?.ok) {
    for (const [sistema, archivo] of [
      ['Windows', 'instalador-windows.exe'],
      ['Mac', 'instalador-mac.pkg'],
    ] as const) {
      const { data } = await db().storage.from('editor').createSignedUrl(archivo, 600, { download: `AfterRAW-${sistema}${archivo.slice(archivo.lastIndexOf('.'))}` });
      if (data?.signedUrl) descargas.push({ sistema, url: data.signedUrl });
    }
  }
  const vence = lic?.vence ? new Date(lic.vence).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' }) : null;
  const suscribirse = (
    <form action={suscribirSinPrueba.bind(null, slug)} className="pf-ctas pf-centro">
      <button className="pf-btn">Suscribirme por {editor.precio} al mes</button>
    </form>
  );
  const wa = e.whatsapp ? waLink(e.whatsapp, `¡Hola! Tengo una consulta sobre ${editor.nombre}.`) : null;

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial" data-marca="afterraw">
      <Barra>
        <a href={`${base}/editor`} className="pf-logo pf-ar-logo">
          <img src="/after-raw/simbolo-96.png" alt="" width={32} height={32} />
          After RAW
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

        {repetida && !lic?.ok ? (
          <div className="pf-ed-entrar">
            <p className="pf-bajada pf-centro">
              Esa cuenta de Mercado Pago o esa tarjeta ya usó la prueba gratis de {editor.nombre} con otra cuenta. La prueba es una sola
              vez por persona, así que no te cobramos nada y cancelamos esa suscripción.
            </p>
            <p className="pf-bajada pf-centro">Si querés seguir usándolo, suscribite directamente: el primer cobro de {editor.precio} se hace hoy.</p>
            {suscribirse}
          </div>
        ) : lic?.ok ? (
          <div className="pf-ed-pasos">
            <article className="pf-ed-paso">
              <span>01</span>
              <h3>Descargá el instalador</h3>
              <p>
                {lic.estado === 'prueba' ? `Tu prueba gratis dura hasta el ${vence}.` : vence ? `Tu suscripción está al día hasta el ${vence}.` : 'Tu licencia está activa.'}
              </p>
              {descargas.length ? (
                <div className="pf-ctas">
                  {descargas.map((d) => (
                    <a key={d.sistema} href={d.url} className="pf-btn">
                      Descargar para {d.sistema}
                    </a>
                  ))}
                </div>
              ) : (
                <p>El instalador se está actualizando. Escribinos y te lo mandamos.</p>
              )}
            </article>
            <article className="pf-ed-paso">
              <span>02</span>
              <h3>Instalalo</h3>
              <p>
                Cerrá Lightroom, abrí el archivo que bajaste y seguí los pasos. Si Windows avisa que protegió tu PC, tocá
                «Más información» y «Ejecutar de todas formas». En Mac, la primera vez hacé clic derecho sobre el archivo y elegí «Abrir».
              </p>
            </article>
            <article className="pf-ed-paso">
              <span>03</span>
              <h3>Entrá con tu cuenta</h3>
              <p>Abrí Lightroom y, la primera vez, ingresá con el mismo correo y contraseña que usaste acá.</p>
            </article>
            {lic.estado === 'prueba' && (
              <article className="pf-ed-paso">
                <span>04</span>
                <h3>Cuando termine la prueba</h3>
                <p>
                  Si querés seguir usándolo, suscribite por {editor.precio} al mes con Mercado Pago. El primer cobro se hace el día que te
                  suscribís, así que conviene hacerlo cuando termine la prueba. Si no te suscribís, no pagás nada.
                </p>
                {suscribirse}
              </article>
            )}
          </div>
        ) : uid && lic ? (
          <div className="pf-ed-entrar">
            <p className="pf-bajada pf-centro">
              {lic.estado === 'prueba'
                ? `Terminó tu prueba gratis. Para seguir usando ${editor.nombre}, suscribite: el primer cobro de ${editor.precio} se hace hoy y después uno por mes.`
                : 'Tu suscripción venció. Para seguir usando el programa, volvé a suscribirte: el primer cobro se hace hoy.'}
            </p>
            {suscribirse}
          </div>
        ) : uid ? (
          <div className="pf-ed-entrar">
            <p className="pf-bajada pf-centro">
              Tu cuenta todavía no empezó la prueba gratis. Son {editor.venta.diasPrueba} días sin pagar nada y sin tarjeta.
            </p>
            <form action={activarPrueba.bind(null, slug)} className="pf-ctas pf-centro">
              <button className="pf-btn">Empezar mis {editor.venta.diasPrueba} días gratis</button>
            </form>
          </div>
        ) : (
          <div className="pf-ed-entrar">
            <p className="pf-bajada pf-centro">
              {preapproval_id
                ? 'Entrá con tu cuenta de After RAW para terminar de activar tu suscripción y descargar el instalador.'
                : 'Entrá con tu cuenta para descargar el instalador.'}
            </p>
            <FormPrueba accion={entrarParaDescargar.bind(null, slug, preapproval_id ?? null)} boton="Entrar" conNombre={false} olvide={`${base}/editor/clave`} />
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
        <a href={`${base}/editor/sugerencias`}>Mandanos una sugerencia</a>
        <a href={`${base}/editor`}>← Volver</a>
      </footer>
    </div>
  );
}

