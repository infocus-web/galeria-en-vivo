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
import '../afterraw.css';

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

/** Lo que hace cada comando del menú del plugin (Archivo › Extras de plugin), con el mismo nombre que ve el usuario. */
const FUNCIONES = [
  { a: 'todo-en-un-clic', t: 'Todo en un clic', d: 'Hace todo junto con la sesión entera: rechaza las fotos malas, revela las buenas con tu estilo y, si querés, les aplica al final un ajuste preestablecido tuyo.' },
  { a: 'rechazar-fotos-malas', t: 'Rechazar fotos malas', d: 'Busca fotos movidas, fuera de foco o con ojos cerrados y les pone la bandera de rechazo. Un deslizador te deja elegir qué tan exigente es. Las dudosas quedan aparte para que las mires vos. No borra nada.' },
  { a: 'imagen-dentro-de-la-imagen', t: 'La imagen dentro de la imagen', d: 'Rescata fotos que parecían perdidas: si el sujeto principal salió movido pero hay otra cara nítida en la foto, la recorta a esa cara. Si hay varias caras nítidas, arma una copia virtual para cada una.' },
  { a: 'editar-con-after-raw', t: 'Editar con After RAW', d: 'Revela las fotos que elegiste con color y luz parejos en toda la sesión, foto por foto. Después las retocás a mano como cualquier foto de Lightroom.' },
  { a: 'aprender-de-este-evento', t: 'Aprender de este evento', d: 'Le mostrás un evento que ya terminaste de corregir y aprende tu forma de editar. Cuantos más eventos le enseñás, más se parece a vos.' },
  { a: 'encuadrar-automaticamente', t: 'Encuadrar automáticamente', d: 'Endereza el horizonte y acomoda el recorte a las personas, con la regla de los tercios y el mismo formato de la foto. No toca las fotos que ya recortaste a mano.' },
  { a: 'blanco-y-negro', t: 'Blanco y negro para repetidas', d: 'En las ráfagas de fotos casi iguales pasa una de cada tres a blanco y negro (nunca la más nítida), para que la entrega tenga variedad.' },
  { a: 'estilo-cine', t: 'Estilo cine', d: 'Suma un look de cine encima de tu edición: sombras verdeazuladas suaves, luces apenas cálidas y piel cuidada. Se adapta solo a las fotos con luces de colores de fiesta.' },
];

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
    <div className="pf" data-theme="oscuro" data-estilo="editorial" data-marca="afterraw">
      <Barra>
        <a href="#" className="pf-logo pf-ar-logo">
          <img src="/after-raw/simbolo-96.png" alt="" width={32} height={32} />
          After RAW
        </a>
        <nav aria-label="Secciones">
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#funciones">Funciones</a>
          {editor.videos && editor.videos.length > 0 && <a href="#videos">Videos</a>}
          {editor.ejemplos.length > 0 && <a href="#ejemplos">Ejemplos</a>}
          {editor.venta && <a href={`${base}/editor/estilos`}>Estilos</a>}
          {editor.venta && <a href={base ? `${base}/editor/comunidad` : '/comunidad'}>Comunidad</a>}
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

      {editor.promo && (
        <section id="presentacion" className="pf-sec">
          <div className="pf-sec-cab">
            <p className="pf-kicker">Presentación</p>
            <h2>{editor.promo.titulo}</h2>
          </div>
          <figure className="pf-ed-video">
            <div className="pf-ed-video-marco">
              <video src={editor.promo.video} poster={editor.promo.poster} controls preload="metadata" playsInline />
            </div>
          </figure>
        </section>
      )}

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

      <section id="funciones" className="pf-sec">
        <div className="pf-sec-cab">
          <p className="pf-kicker">Todo lo que hace</p>
          <h2>Las funciones, una por una</h2>
          <p className="pf-ed-nota">En Lightroom están en Archivo › Extras de plugin. Todo se puede deshacer con Ctrl+Z y cada función deja sus fotos en una colección para que las revises.</p>
          <p className="pf-ed-nota">
            After RAW trabaja con herramientas de inteligencia artificial: detecta rostros y ojos cerrados, mide la nitidez de cada foto,
            calibra el color y la luz, encuadra a las personas y aprende de tus propias ediciones para parecerse cada vez más a vos.
          </p>
        </div>
        <div className="pf-ed-funciones">
          {FUNCIONES.map((f) => (
            <article key={f.t} className="pf-ed-funcion">
              {/* animación corta en loop (sin sonido): muestra lo que hace la función */}
              <video
                className="pf-ed-funcion-anim"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                poster={`/after-raw/funciones/${f.a}.jpg`}
                aria-label={`Animación: ${f.t}`}
              >
                <source src={`/after-raw/funciones/${f.a}.webm`} type="video/webm" />
                <source src={`/after-raw/funciones/${f.a}.mp4`} type="video/mp4" />
              </video>
              <h3>{f.t}</h3>
              <p>{f.d}</p>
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
                      <video src={v.url} poster={v.poster} controls preload="metadata" playsInline />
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
        <section id="ejemplos" className="pf-sec pf-claro">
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
                <li>Los primeros {editor.venta.diasPrueba} días son gratis, sin tarjeta.</li>
                <li>Cuando termine la prueba, si querés seguir, te suscribís por {editor.precio} al mes con Mercado Pago.</li>
                <li>Si no te suscribís, no pagás nada.</li>
              </ul>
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
        {editor.venta && <a href={`${base}/editor/sugerencias`}>Mandanos una sugerencia</a>}
        {/* En afterraw.app no mandamos a la gente a otra web */}
        {!inicio.startsWith('https://') && <a href={inicio}>← Volver al inicio</a>}
      </footer>
    </div>
  );
}
