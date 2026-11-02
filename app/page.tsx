import type { Metadata } from 'next';
import Link from 'next/link';
import QRCode from 'qrcode';
import { db, publicUrl, siteUrl } from '@/lib/server';
import CabeceraScroll from '@/components/CabeceraScroll';
import VideoPortada from '@/components/VideoPortada';
import { DEMO_SLUG } from '@/lib/demo';

// Se regenera cada 5 minutos: así aparece la galería de ejemplo apenas tiene fotos
export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Fotos en vivo · Galerías en vivo para fotógrafos de eventos',
  description:
    'Tus invitados escanean un QR y ven las fotos del evento mientras sucede. Con tu marca, desde tu propio panel.',
  robots: { index: true, follow: true },
};

// Evento público que se muestra funcionando dentro del celular
const DEMO = DEMO_SLUG;
const FOTOS_PARA_MOSTRAR = 6;
// Mosaico de reserva: fotos de public/mosaico/1..8.webp (el color queda de fondo mientras cargan)
const TONOS = ['#3a2f26', '#5b4a3a', '#7a6248', '#463a30', '#8c7356', '#352c25', '#5f5246', '#6d5844'];

const pesos = (n: number) => `$${n.toLocaleString('es-AR')}`;

const PREGUNTAS: [string, string][] = [
  ['¿Los invitados tienen que instalar algo?', 'No. Escanean el QR y la galería se abre en el navegador del teléfono. Las fotos nuevas aparecen solas, sin recargar.'],
  [
    '¿Qué necesito para subir las fotos?',
    'Una computadora con Chrome o Edge. Elegís la carpeta donde exportás y cada foto nueva sube sola mientras la pestaña está abierta. También podés arrastrarlas a mano.',
  ],
  ['¿Las fotos pierden calidad?', 'Los invitados ven y descargan una versión de 2560 px, ideal para el teléfono y para compartir. Los originales quedan siempre con vos.'],
  ['¿Cuánto tiempo queda online la galería?', '60 días desde que creás el evento. Después la galería se cierra y las fotos se borran del servidor.'],
  ['¿Puedo sacar fotos de la galería?', 'Sí, desde tu panel, de a una o varias juntas. Tu cliente también puede ocultar o borrar fotos con su propio acceso.'],
  [
    '¿Cómo empiezo?',
    'Creás tu cuenta gratis, confirmás tu mail y conectás tu Mercado Pago. Desde ese momento ya podés crear eventos.',
  ],
  [
    '¿Cómo conecto mi Mercado Pago?',
    'En tu panel, en Mi estudio → Cobros, tocás «Conectar Mercado Pago», entrás a tu cuenta de Mercado Pago y autorizás. Listo: no hace falta copiar claves ni datos, y nunca vemos tu contraseña.',
  ],
  [
    '¿Cómo cobro las fotos que vendo?',
    'Al crear el evento elegís «Venta» y ponés tus precios. Los invitados pagan con tarjeta, débito o dinero en cuenta y la plata entra directo en tu Mercado Pago; la comisión de la plataforma se descuenta sola en cada cobro.',
  ],
];

// Íconos dibujados (trazo 1.75, mismo peso en toda la página)
function Ico({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
const I = {
  check: 'M20 6 9 17l-5-5',
  imagen: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15 9.5h.01',
  ojo: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  carpeta: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
};

export default async function Inicio() {
  // Los planes salen de config_plataforma (los mismos del marketplace); si falla, se usan los vigentes
  let cfg: Record<string, unknown> | null = null;
  let fotosDemo = 0;
  let tira: { src: string; w: number; h: number }[] = [];

  try {
    cfg = (await db().from('config_plataforma').select('*').maybeSingle()).data;
    const { data: ev } = await db().from('gv_events').select('id,active').eq('slug', DEMO).maybeSingle();
    if (ev?.active) {
      const { data: fotos, count } = await db()
        .from('gv_photos')
        .select('thumb_path,width,height', { count: 'exact' })
        .eq('event_id', ev.id)
        .eq('hidden', false)
        .order('created_at', { ascending: false })
        .limit(12);
      fotosDemo = count ?? 0;
      tira = (fotos ?? []).map((f) => ({ src: publicUrl(f.thumb_path as string), w: f.width as number, h: f.height as number }));

    }
  } catch {}
  const gratis = Number(cfg?.comision_gratis_pct ?? 10);
  const pro = Number(cfg?.comision_pro_pct ?? 2);
  const cuota = Number(cfg?.cuota_pro_mensual ?? 25000);
  const conDemo = fotosDemo >= FOTOS_PARA_MOSTRAR;
  const qr = await QRCode.toString(`${siteUrl()}/e/${DEMO}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#09090b', light: '#ffffff' } });

  return (
    <main className="lp">
      <CabeceraScroll />
      <header className="lp-nav">
        <div className="lp-w">
          <Link href="/" className="lp-marca">
            Fotos en vivo
          </Link>
          <div className="lp-nav-sec">
            <a href="#funciones" className="lp-link">
              Funciones
            </a>
            <a href="#planes" className="lp-link">
              Planes
            </a>
            <a href="#preguntas" className="lp-link">
              Preguntas
            </a>
          </div>
          <nav>
            <Link href="/ingresar" className="lp-link lp-ingresar">
              Ingresar
            </Link>
            <Link href="/registro" className="btn">
              Crear cuenta
            </Link>
          </nav>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-w">
          <div className="lp-hero-grid">
            <div className="lp-hero-txt">
              <div className="lp-kicker">
                <span className="lp-kicker-punto" aria-hidden />
                <span>Galerías en vivo</span>
                <span className="lp-kicker-sep" aria-hidden>
                  ·
                </span>
                <span className="lp-kicker-gris">Para fotógrafos de eventos</span>
              </div>
              <h1>
                Tus invitados ven las fotos <em>en vivo</em>, durante el evento.
              </h1>
              <p>
                Escanean un QR y cada foto aparece en su teléfono segundos después de que la exportás. Con tu marca, desde tu propio
                panel.
              </p>
              <div className="lp-ctas">
                <Link href="/registro" className="btn">
                  Crear mi cuenta
                </Link>
                {conDemo ? (
                  <a href={`/e/${DEMO}`} target="_blank" rel="noreferrer" className="btn ghost">
                    Ver galería de ejemplo
                  </a>
                ) : (
                  <Link href="/ingresar" className="btn ghost">
                    Ya tengo cuenta
                  </Link>
                )}
              </div>
              <a href="#como-funciona" className="lp-ver-video">
                <i aria-hidden>▶</i>
                <span>Ver cómo funciona · 2 min</span>
              </a>
              <div className="lp-garantias">
                {['Sin apps para los invitados', 'Con tu logo y tu WhatsApp', 'QR listo al instante'].map((t) => (
                  <span key={t}>
                    <Ico d={I.check} size={15} /> {t}
                  </span>
                ))}
              </div>
            </div>

            <figure className="lp-foto">
              <img src="/marca/portada.webp" alt="Invitados de una fiesta sacándose una foto con el celular" width={1600} height={1067} fetchPriority="high" />
              <span className="lp-foto-scrim" aria-hidden />
              <VideoPortada />
              <span className="lp-foto-live">
                <i aria-hidden />
                En vivo
              </span>
              <figcaption className="lp-foto-card">
                <span className="lp-foto-card-cab">
                  <b>
                    <span aria-hidden>⚡</span> Foto nueva en la galería
                  </b>
                  <span>DSC_0412 · recién subida</span>
                </span>
                <span>Los invitados escanean el QR del evento y la ven en su teléfono sin recargar la página.</span>
              </figcaption>
            </figure>
          </div>

          <dl className="lp-datos">
            <div>
              <dd>QR</dd>
              <dt>Listo al crear el evento</dt>
            </div>
            <div>
              <dd className="ambar">2560 px</dd>
              <dt>Fotos para ver y descargar</dt>
            </div>
            <div>
              <dd>0 apps</dd>
              <dt>Para los invitados</dt>
            </div>
            <div>
              <dd>60 días</dd>
              <dt>Online por evento</dt>
            </div>
          </dl>

          <div className="lp-escena">
            <figure className="lp-tel">
              <div className="lp-tel-marco">
                <div className="lp-tel-pantalla">
                  <span className="lp-tel-isla" aria-hidden />
                  {conDemo ? (
                    <iframe src={`/e/${DEMO}`} title="Galería de ejemplo funcionando" loading="lazy" />
                  ) : (
                    <div className="lp-mosaico" aria-hidden>
                      {TONOS.map((t, i) => (
                        <span
                          key={i}
                          style={{
                            background: `${t} url(/mosaico/${i + 1}.webp) center / cover no-repeat`,
                            animationDelay: `${0.3 + i * 0.35}s`,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </figure>
            <div className="lp-flota f1" aria-hidden>
              <span className="lp-flota-ico">
                <Ico d={I.imagen} />
              </span>
              <span>
                <b>Foto nueva en la galería</b>
                <small>DSC_0412 · recién subida</small>
              </span>
            </div>
            <div className="lp-flota f2" aria-hidden>
              <span className="lp-flota-ico">
                <Ico d={I.ojo} />
              </span>
              <span>
                <b>Tus invitados la ven ya</b>
                <small>sin recargar la página</small>
              </span>
            </div>
          </div>
          {conDemo && (
            <p className="lp-escena-pie">
              Es una galería real: deslizá y tocá una foto.{' '}
              <a href={`/e/${DEMO}`} target="_blank" rel="noreferrer">
                Abrirla completa
              </a>
            </p>
          )}
        </div>
      </section>

      <section className="lp-video" id="como-funciona">
        <div className="lp-w">
          <div className="lp-sec-cab lp-centro lp-rev">
            <h2>Mirá cómo funciona.</h2>
            <p className="lp-sec-bajada">Un recorrido por todo Fotos en vivo: de crear tu cuenta al pedido listo para el laboratorio.</p>
          </div>
          <div className="lp-video-caja lp-rev">
            {/* preload=none: el video (10 MB) se descarga recién cuando tocan play */}
            <video controls playsInline preload="none" poster="/video/recorrido.jpg" width={1920} height={1080}>
              <source src="/video/recorrido.mp4" type="video/mp4" />
            </video>
          </div>
        </div>
      </section>

      {tira.length >= FOTOS_PARA_MOSTRAR && (
        <section className="lp-tira">
          <div className="lp-w">
            <div className="lp-tira-cab lp-rev">
              <h2>Así se ve una galería en vivo.</h2>
              <a href={`/e/${DEMO}`} target="_blank" rel="noreferrer" className="btn ghost">
                Ver la galería de ejemplo
              </a>
            </div>
            <div className="lp-tira-fotos">
              {tira.map((f) => (
                <img key={f.src} src={f.src} alt="" loading="lazy" width={f.w} height={f.h} className="lp-rev" />
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="lp-banda">
        <div className="lp-w">
          <div className="lp-banda-caja lp-rev">
            <img src="/marca/invitados.webp" alt="" width={1400} height={934} loading="lazy" />
            <span className="lp-banda-scrim" aria-hidden />
            <div className="lp-banda-txt">
              <p className="lp-kicker">
                <span className="lp-kicker-punto" aria-hidden />
                <span>Mientras pasa</span>
              </p>
              <h2>Mientras sacás, ellos ya la están viendo.</h2>
              <p>
                Cada foto que exportás llega en segundos al teléfono de cada invitado. Sin apps, sin esperar a la entrega, sin pasar
                fotos por WhatsApp.
              </p>
            </div>
            <dl className="lp-banda-datos">
              <div>
                <dt>Subida</dt>
                <dd>Automática</dd>
              </div>
              <div>
                <dt>Llega en</dt>
                <dd>Segundos</dd>
              </div>
              <div>
                <dt>Formato</dt>
                <dd>2560 px</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="lp-sec" id="funciones">
        <div className="lp-w">
          <div className="lp-sec-cab lp-centro lp-rev">
            <h2>Todo lo que pasa en el evento, resuelto.</h2>
            <p className="lp-sec-bajada">Vos sacás fotos. La plataforma se encarga de achicarlas, subirlas y mostrarlas en cada teléfono.</p>
          </div>
          <div className="lp-bento">
            <article className="lp-cel c-a lp-rev">
              <h3>Las fotos suben solas</h3>
              <p>Elegís la carpeta donde exporta Lightroom. Cada foto nueva se achica, sube y aparece en la galería. Sin instalar nada, sin repetidas.</p>
              <div className="lp-cel-demo lp-carpeta" aria-hidden>
                <div>
                  <span>
                    <Ico d={I.carpeta} size={14} /> DSC_0410.jpg
                  </span>
                  <em>✓ en la galería</em>
                </div>
                <div>
                  <span>
                    <Ico d={I.carpeta} size={14} /> DSC_0411.jpg
                  </span>
                  <em>✓ en la galería</em>
                </div>
                <div className="subiendo">
                  <span>
                    <Ico d={I.carpeta} size={14} /> DSC_0412.jpg
                  </span>
                  <em>subiendo…</em>
                </div>
              </div>
            </article>
            <article className="lp-cel c-b lp-rev">
              <h3>QR y cartel listos</h3>
              <p>Cartel A5 para imprimir o el QR en alta para tu diseño.</p>
              <div className="lp-cel-demo">
                <div className="lp-qr" dangerouslySetInnerHTML={{ __html: qr }} />
              </div>
            </article>
            <article className="lp-cel c-c lp-rev">
              <h3>Tu marca al pie</h3>
              <p>Tu logo o nombre y tu WhatsApp en cada galería. Cada invitado sabe quién sacó las fotos.</p>
              <div className="lp-cel-demo">
                <span className="lp-credito">
                  Fotos de <b>Tu Estudio</b> <i>WhatsApp</i>
                </span>
              </div>
            </article>
            <article className="lp-cel c-d lp-rev">
              <h3>Vos decidís qué se puede</h3>
              <p>Descargar, compartir o solo mirar. El cambio llega al instante a quien la tenga abierta.</p>
              <div className="lp-cel-demo lp-llaves" aria-hidden>
                <div>
                  Descargar <span className="lp-llave on" />
                </div>
                <div>
                  Compartir <span className="lp-llave on" />
                </div>
                <div>
                  Solo ver <span className="lp-llave" />
                </div>
              </div>
            </article>
            <article className="lp-cel c-e lp-rev">
              <h3>Pedidos de impresión</h3>
              <p>Tu cliente elige fotos, tamaños y copias. Te llega un mail y bajás un ZIP ordenado por tamaño.</p>
              <div className="lp-cel-demo lp-pedido" aria-hidden>
                <div>
                  <span>10×15</span>
                  <b>24 copias</b>
                </div>
                <div>
                  <span>15×21</span>
                  <b>8 copias</b>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section className="lp-sec">
        <div className="lp-w">
          <div className="lp-sec-cab lp-centro lp-rev">
            <h2>Cómo empezar.</h2>
          </div>
          <ol className="lp-pasos">
            <li className="lp-rev">
              <b>Creás tu cuenta</b>
              <span>Es gratis. Solo tenés que confirmar tu mail.</span>
            </li>
            <li className="lp-rev">
              <b>Conectás tu Mercado Pago</b>
              <span>Es obligatorio, aunque no vendas. Un botón en tu panel: entrás a Mercado Pago y autorizás. Lo que vendas entra directo en tu cuenta.</span>
            </li>
            <li className="lp-rev">
              <b>Creás el evento</b>
              <span>Nombre, portada y precios si vendés. El link y el QR para las mesas quedan listos al instante.</span>
            </li>
            <li className="lp-rev">
              <b>Sacás fotos</b>
              <span>Cada foto que exportás aparece en los teléfonos de los invitados, y la pueden comprar ahí mismo.</span>
            </li>
          </ol>
        </div>
      </section>

      <section className="lp-sec" id="planes">
        <div className="lp-w">
          <div className="lp-sec-cab lp-centro lp-rev">
            <h2>Pagás solo cuando vendés.</h2>
            <p className="lp-sec-bajada">
              La galería en vivo es gratis. Si vendés fotos, la comisión se descuenta sola en cada cobro de Mercado Pago, según tu plan.
            </p>
          </div>
          <div className="lp-planes">
            <article className="lp-plan lp-rev">
              <h3>Gratis</h3>
              <p className="lp-precio">
                {gratis}%<small>por venta</small>
              </p>
              <ul>
                <li>
                  <Ico d={I.check} size={15} />
                  <span>Sin cuota mensual</span>
                </li>
                <li>
                  <Ico d={I.check} size={15} />
                  <span>Pagás solo cuando vendés</span>
                </li>
                <li>
                  <Ico d={I.check} size={15} />
                  <span>Galería en vivo, QR y tu marca incluidos</span>
                </li>
                <li>
                  <Ico d={I.check} size={15} />
                  <span>Hasta 3 eventos online a la vez (los de venta no cuentan)</span>
                </li>
              </ul>
            </article>
            <article className="lp-plan pro lp-rev">
              <h3>
                Pro <span className="lp-plan-chip">Para los que venden seguido</span>
              </h3>
              <p className="lp-precio">
                {pro}%<small>por venta</small>
              </p>
              <ul>
                <li>
                  <Ico d={I.check} size={15} />
                  <span>{pesos(cuota)} por mes</span>
                </li>
                <li>
                  <Ico d={I.check} size={15} />
                  <span>Conviene si vendés más de {pesos(Math.round(cuota / ((gratis - pro) / 100)))} por mes</span>
                </li>
                <li>
                  <Ico d={I.check} size={15} />
                  <span>Todo lo del plan Gratis, con eventos ilimitados</span>
                </li>
              </ul>
            </article>
          </div>
          <p className="lp-planes-nota">Empezás en el plan Gratis. Para pasar a Pro, pedilo desde Ayuda en tu panel.</p>
        </div>
      </section>

      <section className="lp-sec" id="preguntas">
        <div className="lp-w lp-faq-w">
          <div className="lp-rev">
            <h2>Preguntas frecuentes</h2>
          </div>
          <div className="lp-faq">
            {PREGUNTAS.map(([p, r]) => (
              <details key={p}>
                <summary>{p}</summary>
                <p>{r}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-final">
        <div className="lp-w">
          <div className="lp-final-caja lp-rev">
            <img className="lp-final-foto" src="/marca/camara.webp" alt="" width={1800} height={1201} loading="lazy" />
            <h2>Tu próximo evento, en vivo.</h2>
            <p>Creá tu cuenta, armá el evento y llevá el QR. Tus invitados hacen el resto.</p>
            <Link href="/registro" className="btn">
              Crear mi cuenta
            </Link>
          </div>
        </div>
      </section>

      <footer className="lp-pie">
        <div className="lp-w">
          <span>Fotos en vivo</span>
          <span className="lp-pie-links">
            <Link href="/privacidad">Privacidad</Link>
            <Link href="/terminos">Términos</Link>
            <Link href="/ingresar">Ingresar</Link>
          </span>
        </div>
      </footer>
    </main>
  );
}
