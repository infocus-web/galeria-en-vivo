import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { publicUrl, siteUrl } from '@/lib/server';
import { fotosPortfolio } from '@/lib/portfolio';
import { dominioDeSlug, dominioEditorDeSlug } from '@/lib/dominios';
import { estiloDe } from '@/lib/estilos';
import { baseDe, estudioPorSlug, inicioDe, waLink } from '../datos';
import Barra from '../Barra';
import AntesDespues from '../AntesDespues';
import FormPrueba from './FormPrueba';
import FondosHero from './FondosHero';
import { empezarPrueba } from './actions';
import '../portfolio.css';
import '../editorial.css';

async function cargar(slug: string) {
  const e = await estudioPorSlug(slug);
  const editor = estiloDe(slug)?.editor;
  if (!e || !editor) return null;
  return { e, editor };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const d = await cargar(slug);
  if (!d) return { title: 'Editor' };
  const propio = dominioEditorDeSlug(slug);
  const dominio = dominioDeSlug(slug);
  return {
    title: `${d.editor.nombre} · ${d.e.nombre}`,
    description: d.editor.bajada,
    robots: { index: true, follow: true },
    alternates: { canonical: propio ? `https://${propio}/` : dominio ? `https://${dominio}/editor` : `${siteUrl()}/f/${slug}/editor` },
  };
}

/** Link de YouTube → embed sin cookies; cualquier otra cosa se toma como archivo de video. */
function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
  return m ? m[1] : null;
}

const PASOS = [
  { t: 'Cargás la sesión', d: 'Abrís en Lightroom las fotos del evento o de la sesión, como siempre.' },
  { t: 'Elige las mejores', d: 'El editor separa las fotos que valen la pena de las repetidas, movidas o con ojos cerrados.' },
  { t: 'Edita toda la sesión', d: 'Aplica color y luz consistentes foto por foto, y vos ajustás lo que quieras antes de exportar.' },
  { t: 'Aprende de vos', d: 'Con cada sesión que corregís aprende tu forma de editar. Podés compartir tu estilo con otros fotógrafos o usar el de ellos.' },
];

/** Fecha del primer cobro (hoy + días de prueba), en palabras: "15 de diciembre". */
function primerCobro(dias: number) {
  const d = new Date(Date.now() + dias * 86400000);
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' });
}

export default async function EditorPublico({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [d, base] = await Promise.all([cargar(slug), baseDe(slug)]);
  if (!d) notFound();
  const { e, editor } = d;
  const fotos = await fotosPortfolio(e.id);
  const portada = fotos.find((f) => f.width > f.height * 1.2) ?? fotos[0];
  const inicio = await inicioDe(slug);
  const wa = e.whatsapp ? waLink(e.whatsapp, `¡Hola! Quiero saber más de ${editor.nombre}.`) : null;
  const pedir = wa ? { href: wa, target: '_blank', rel: 'noopener noreferrer' } : { href: `${inicio}#contacto` };

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial">
      <Barra>
        <a href={inicio} className="pf-logo">
          {e.nombre}
        </a>
        <nav aria-label="Secciones">
          <a href={`${inicio}#trabajos`}>Trabajos</a>
          <a href="#como-funciona">Cómo funciona</a>
          {editor.videos && editor.videos.length > 0 && <a href="#videos">Videos</a>}
          {editor.venta && <a href={`${base}/editor/estilos`}>Estilos</a>}
          <a href="#precio">Precio</a>
        </nav>
      </Barra>

      <section className="pf-hero pf-ed-hero">
        {editor.fondos?.length ? (
          <FondosHero fotos={editor.fondos} />
        ) : editor.fondo ? (
          <img
            className="pf-hero-img"
            src={editor.fondo}
            srcSet={editor.fondoChico ? `${editor.fondoChico} 1280w, ${editor.fondo} 2560w` : undefined}
            sizes="100vw"
            alt=""
            fetchPriority="high"
          />
        ) : (
          portada && <img className="pf-hero-img" src={publicUrl(portada.web_path)} alt="" width={portada.width} height={portada.height} fetchPriority="high" />
        )}
        <div className="pf-hero-txt">
          <p className="pf-kicker">Editor para Lightroom</p>
          <h1>{editor.nombre}</h1>
          <p className="pf-bajada">{editor.bajada}</p>
          <div className="pf-ctas">
            <a {...(editor.venta ? { href: '#precio' } : pedir)} className="pf-btn">
              {editor.venta ? `Probar ${editor.venta.diasPrueba} días gratis` : 'Lo quiero'}
            </a>
            <a href="#como-funciona" className="pf-btn pf-btn-2">
              Cómo funciona
            </a>
          </div>
        </div>
      </section>

      <section id="como-funciona" className="pf-sec">
        <div className="pf-sec-cab">
          <p className="pf-kicker">Cómo funciona</p>
          <h2>Desde la captura hasta la entrega</h2>
        </div>
        <div className="pf-ed-pasos">
          {PASOS.map((p, i) => (
            <article key={p.t} className="pf-ed-paso">
              <span>{String(i + 1).padStart(2, '0')}</span>
              <h3>{p.t}</h3>
              <p>{p.d}</p>
            </article>
          ))}
        </div>
      </section>

      {editor.videos && editor.videos.length > 0 && (
        <section id="videos" className="pf-sec">
          <div className="pf-sec-cab">
            <p className="pf-kicker">Paso a paso</p>
            <h2>Miralo en Lightroom</h2>
          </div>
          <div className="pf-ed-videos">
            {editor.videos.map((v) => {
              const id = youtubeId(v.url);
              return (
                <figure key={v.url} className="pf-ed-video">
                  <div className="pf-ed-video-marco">
                    {id ? (
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${id}?rel=0`}
                        title={v.titulo}
                        loading="lazy"
                        allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                        allowFullScreen
                      />
                    ) : (
                      <video src={v.url} controls preload="metadata" playsInline />
                    )}
                  </div>
                  <figcaption>{v.titulo}</figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      {editor.ejemplos.length > 0 && (
        <section className="pf-sec pf-claro">
          <div className="pf-sec-cab">
            <p className="pf-kicker">Resultados</p>
            <h2>Antes y después</h2>
          </div>
          <div className="pf-ed-ejemplos">
            {editor.ejemplos.map((x) => (
              <AntesDespues key={x.despues} {...x} />
            ))}
          </div>
        </section>
      )}

      <section id="precio" className="pf-sec pf-ed-precio">
        <div className="pf-sec-cab">
          <p className="pf-kicker">Precio</p>
          <h2>{!editor.precio ? 'Consultá el precio' : editor.periodo ? 'Suscripción' : 'Un solo pago'}</h2>
        </div>
        {editor.precio && (
          <p className="pf-monto">
            {editor.precio}
            {editor.periodo && <small className="pf-periodo"> {editor.periodo}</small>}
          </p>
        )}
        {editor.venta ? (
          <>
            <div className="pf-ed-hoy">
              <p className="pf-ed-hoy-monto">
                Hoy pagás <strong>$ 0</strong>
              </p>
              <ul>
                <li>Los primeros {editor.venta.diasPrueba} días son gratis.</li>
                <li>
                  El primer cobro de {editor.precio} se hace el <strong>{primerCobro(editor.venta.diasPrueba)}</strong>, y después
                  uno por mes.
                </li>
                <li>Si cancelás antes de esa fecha, no pagás nada.</li>
              </ul>
              <p className="pf-ed-hoy-nota">
                Mercado Pago te va a pedir una tarjeta para el cobro de después de la prueba. Ahí vas a ver el precio por mes y la fecha:
                hoy no se cobra.
              </p>
            </div>
            <FormPrueba accion={empezarPrueba.bind(null, slug)} boton={`Probar ${editor.venta.diasPrueba} días gratis`} olvide={`${base}/editor/clave`} />
            <p className="pf-bajada pf-centro">
              ¿Ya tenés cuenta? <a href={`${base}/editor/listo`}>Descargá el instalador</a>.
            </p>
          </>
        ) : (
          <>
            <p className="pf-bajada pf-centro">Escribime y te cuento cómo instalarlo, qué incluye y cómo lo pagás.</p>
            <div className="pf-ctas">
              <a {...pedir} className="pf-btn">
                {wa ? 'Escribime por WhatsApp' : 'Escribime'}
              </a>
            </div>
          </>
        )}
      </section>

      <footer className="pf-pie">
        <span>
          © {new Date().getFullYear()} {e.nombre}
        </span>
        <a href={inicio}>← Volver al inicio</a>
      </footer>
    </div>
  );
}
