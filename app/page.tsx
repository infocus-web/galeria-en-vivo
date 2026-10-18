import type { Metadata } from 'next';
import Link from 'next/link';
import { db } from '@/lib/server';

// Se regenera cada 5 minutos: así aparece la galería de ejemplo apenas tiene fotos
export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Fotos en vivo · Galerías en vivo para fotógrafos de eventos',
  description:
    'Tus invitados escanean un QR y ven las fotos del evento mientras sucede. Con tu marca, desde tu propio panel.',
  robots: { index: true, follow: true },
};

// Tonos de los mosaicos: los mismos colores de espera que usa la galería mientras carga cada foto
const TONOS = ['#3a2f26', '#5b4a3a', '#2a2724', '#7a6248', '#463a30', '#22201d', '#8c7356', '#352c25', '#5f5246', '#2e2925', '#6d5844', '#403731'];
const ALTOS = [1.3, 0.8, 1, 1.25, 0.75, 1.1, 0.9, 1.3, 1, 0.8, 1.2, 0.95];

const pesos = (n: number) => `$${n.toLocaleString('es-AR')}`;

export default async function Inicio() {
  // Los planes salen de config_plataforma (los mismos del marketplace); si falla, se usan los valores vigentes
  let cfg: Record<string, unknown> | null = null;
  try {
    cfg = (await db().from('config_plataforma').select('*').maybeSingle()).data;
  } catch {}
  const gratis = Number(cfg?.comision_gratis_pct ?? 10);
  const pro = Number(cfg?.comision_pro_pct ?? 2);
  const cuota = Number(cfg?.cuota_pro_mensual ?? 25000);

  return (
    <main className="lp" data-theme="oscuro">
      <header className="lp-nav">
        <span className="lp-marca">Fotos en vivo</span>
        <nav className="row">
          <Link href="/ingresar" className="lp-link">
            Ingresar
          </Link>
          <Link href="/registro" className="btn">
            Crear cuenta
          </Link>
        </nav>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-txt">
          <h1>Las fotos del evento, mientras el evento sucede.</h1>
          <p>
            Tus invitados escanean un QR y ven cada foto en su teléfono a los segundos de que la subís. Con tu nombre y tu
            WhatsApp al pie de cada galería.
          </p>
          <div className="row">
            <Link href="/registro" className="btn lp-cta">
              Crear mi cuenta
            </Link>
            <Link href="/ingresar" className="btn ghost lp-cta">
              Ya tengo cuenta
            </Link>
          </div>
        </div>

        <div className="lp-mosaico" aria-hidden>
          <span className="lp-vivo">
            <i /> En vivo
          </span>
          <div className="lp-cols">
            {[0, 1, 2].map((c) => (
              <div key={c} className="lp-col">
                {TONOS.filter((_, i) => i % 3 === c).map((t, k) => {
                  const i = k * 3 + c;
                  return <span key={i} style={{ background: t, aspectRatio: `1 / ${ALTOS[i]}`, animationDelay: `${0.25 + i * 0.32}s` }} />;
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-sec">
        <h2>Cómo funciona</h2>
        <ol className="lp-pasos">
          <li>
            <b>Creás el evento</b>
            <span>Nombre, portada, estilo claro u oscuro. El link y el QR quedan listos al instante.</span>
          </li>
          <li>
            <b>Imprimís el cartel</b>
            <span>Un cartel A5 con el QR para las mesas o la entrada. También podés bajar el QR en alta para tu diseño.</span>
          </li>
          <li>
            <b>Subís las fotos</b>
            <span>Desde el navegador, arrastrándolas. Se achican antes de subir y aparecen solas en todos los teléfonos.</span>
          </li>
        </ol>
      </section>

      <section className="lp-sec">
        <h2>Lo que incluye</h2>
        <dl className="lp-inc">
          <div>
            <dt>Tu marca en cada galería</dt>
            <dd>Tu logo o tu nombre y tu WhatsApp, discretos al pie. Cada invitado sabe quién sacó las fotos.</dd>
          </div>
          <div>
            <dt>Descargar, compartir o solo ver</dt>
            <dd>Vos decidís si los invitados pueden bajar y compartir las fotos. El cambio les llega al instante.</dd>
          </div>
          <div>
            <dt>Pedidos de impresión</dt>
            <dd>Tu cliente elige fotos, tamaños y copias. Te llega un mail y bajás el pedido en un ZIP ordenado por tamaño.</dd>
          </div>
          <div>
            <dt>Acceso para tu cliente</dt>
            <dd>Con un usuario y clave propios puede ocultar o borrar fotos de su galería antes de que las vean todos.</dd>
          </div>
        </dl>
      </section>

      <section className="lp-sec">
        <h2>Planes</h2>
        <div className="lp-planes">
          <article>
            <h3>Gratis</h3>
            <p className="lp-precio">
              {gratis} %<small> por venta</small>
            </p>
            <p>Sin cuota mensual. Pagás solo cuando vendés.</p>
          </article>
          <article className="pro">
            <h3>Pro</h3>
            <p className="lp-precio">
              {pro} %<small> por venta</small>
            </p>
            <p>Más {pesos(cuota)} por mes. Conviene cuando vendés seguido.</p>
          </article>
        </div>
        <p className="lp-nota">Revisamos cada cuenta nueva antes de habilitarla.</p>
      </section>

      <section className="lp-fin">
        <h2>Probalo en tu próximo evento.</h2>
        <Link href="/registro" className="btn lp-cta">
          Crear mi cuenta
        </Link>
      </section>

      <footer className="lp-pie">
        <span>Fotos en vivo</span>
        <Link href="/ingresar">Ingresar</Link>
      </footer>
    </main>
  );
}
