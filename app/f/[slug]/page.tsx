import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { publicUrl, siteUrl } from '@/lib/server';
import { CATEGORIAS, estudioExtra, fotosPortfolio, opinionesDe, serviciosDe, trabajosDe } from '@/lib/portfolio';
import { linkRed } from '@/lib/redes';
import { dominioDeSlug } from '@/lib/dominios';
import { baseDe, estudioPorSlug, waLink } from './datos';
import Barra from './Barra';
import Galeria from './Galeria';
import FormConsulta from './FormConsulta';
import { estiloDe } from '@/lib/estilos';
import './portfolio.css';
import './editorial.css';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const e = await estudioPorSlug(slug);
  if (!e) return { title: 'Portfolio' };
  const fotos = await fotosPortfolio(e.id);
  const desc = `Fotografía de eventos, retratos, retrato escolar y restauración — ${e.nombre}.`;
  const dominio = dominioDeSlug(e.slug);
  return {
    title: `${e.nombre} · Fotografía`,
    description: desc,
    robots: { index: true, follow: true },
    alternates: { canonical: dominio ? `https://${dominio}` : `${siteUrl()}/f/${e.slug}` },
    openGraph: {
      title: e.nombre,
      description: desc,
      type: 'website',
      images: fotos[0] ? [{ url: publicUrl(fotos[0].web_path), width: fotos[0].width, height: fotos[0].height }] : undefined,
    },
  };
}

export default async function PortfolioPublico({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ servicio?: string }>;
}) {
  const [{ slug }, { servicio: servicioPedido }] = await Promise.all([params, searchParams]);
  const e = await estudioPorSlug(slug);
  if (!e) notFound();
  const [fotos, extra, trabajos, servicios, opiniones, base] = await Promise.all([
    fotosPortfolio(e.id),
    estudioExtra(e.id),
    trabajosDe(e.id),
    serviciosDe(e.id),
    opinionesDe(e.id),
    baseDe(slug),
  ]);

  const cats = CATEGORIAS.filter((c) => fotos.some((f) => f.categoria === c.id)).map((c) => ({ id: c.id, nombre: c.nombre }));
  // Portada: la primera horizontal (la más reciente o destacada), o la primera que haya
  const portada = fotos.find((f) => f.width > f.height * 1.2) ?? fotos[0];
  const red = e.instagram ? linkRed(e.instagram) : null;
  const wa = e.whatsapp ? waLink(e.whatsapp) : null;
  // Trabajos con fotos, cada uno con su foto de tapa (la primera horizontal)
  const conFotos = trabajos
    .map((t) => {
      const deT = fotos.filter((f) => f.trabajo_id === t.id);
      return { t, n: deT.length, tapa: deT.find((f) => f.width > f.height) ?? deT[0] };
    })
    .filter((x) => x.n > 0);
  const inicio = base || '/';
  const ed = estiloDe(e.slug);
  const nombreCat = (id: string) => CATEGORIAS.find((c) => c.id === id)?.nombre ?? 'Fotografía';
  // Foto de fondo para la banda del editor: otra horizontal distinta de la portada
  const fondoEditor = fotos.find((f) => f.id !== portada?.id && f.width > f.height * 1.2);
  // Editorial: estas secciones van en blanco hueso, las demás en negro
  const claro = ed ? ' pf-claro' : '';

  const trabajosSec = conFotos.length > 0 && (
    <section key="trabajos" id="trabajos" className="pf-sec">
      <div className="pf-sec-cab">
        <p className="pf-kicker">Historias</p>
        <h2>Trabajos</h2>
      </div>
      <div className="pf-trabajos">
        {conFotos.map(({ t, n, tapa }) => (
          <a key={t.id} href={`${base}/t/${t.slug}`} className="pf-trabajo">
            <span className="pf-trabajo-img">
              {tapa && <img src={publicUrl(tapa.thumb_path)} alt={`${t.titulo}, ${e.nombre}`} width={tapa.width} height={tapa.height} loading="lazy" />}
            </span>
            <span className="pf-trabajo-txt">
              <small>{nombreCat(t.categoria)}</small>
              <b>{t.titulo}</b>
              <span>
                {[t.lugar, t.fecha && new Date(`${t.fecha}T12:00:00`).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })]
                  .filter(Boolean)
                  .join(' · ')}
                {t.lugar || t.fecha ? ' · ' : ''}
                {n} fotos
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );

  const galeriaSec =
    fotos.length > 0 ? (
      <section key="galeria" id={conFotos.length ? 'galeria' : 'trabajos'} className={`pf-sec${claro}`}>
        <div className="pf-sec-cab">
          <p className="pf-kicker">Portfolio</p>
          <h2>{conFotos.length ? 'Galería' : 'Trabajos'}</h2>
        </div>
        <Galeria
          categorias={cats}
          limite={ed ? 15 : undefined}
          fotos={fotos.map((f) => ({
            id: f.id,
            categoria: f.categoria,
            thumb: publicUrl(f.thumb_path),
            web: publicUrl(f.web_path),
            w: f.width,
            h: f.height,
            alt: `${nombreCat(f.categoria)}, foto de ${e.nombre}`,
          }))}
        />
      </section>
    ) : (
      <section key="galeria" id="trabajos" className="pf-sec">
        <p className="pf-vacio">Muy pronto, los trabajos.</p>
      </section>
    );

  const serviciosSec = servicios.length > 0 && (
    <section key="servicios" id="servicios" className="pf-sec">
      <div className="pf-sec-cab">
        <p className="pf-kicker">Servicios</p>
        <h2>Cómo puedo ayudarte</h2>
      </div>
      <div className="pf-servicios">
        {servicios.map((s, i) => (
          <article key={s.id} className="pf-servicio">
            <span className="pf-servicio-n">{String(i + 1).padStart(2, '0')}</span>
            <h3>{s.titulo}</h3>
            {s.descripcion && <p>{s.descripcion}</p>}
            {s.incluye && (
              <ul>
                {s.incluye
                  .split('\n')
                  .map((x) => x.trim())
                  .filter(Boolean)
                  .map((x) => (
                    <li key={x}>{x}</li>
                  ))}
              </ul>
            )}
            <a href={`?servicio=${encodeURIComponent(s.titulo)}#contacto`} className="pf-btn pf-btn-2">
              Consultar
            </a>
          </article>
        ))}
      </div>
    </section>
  );

  const opinionesSec = opiniones.length > 0 && (
    <section key="opiniones" className={`pf-sec${claro}`}>
      <div className="pf-sec-cab">
        <p className="pf-kicker">Opiniones</p>
        <h2>Lo que dicen mis clientes</h2>
      </div>
      <div className="pf-opiniones">
        {opiniones.map((o) => (
          <figure key={o.id} className="pf-opinion">
            <blockquote>«{o.texto}»</blockquote>
            <figcaption>
              <b>{o.nombre}</b>
              {o.evento && <span>{o.evento}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );

  const sobreSec = extra.bio && (
    <section key="sobre" id="sobre-mi" className={`pf-sec pf-sobre${claro}`}>
      {ed?.fotoSobreMi ? (
        <figure className="pf-marco">
          <img src={ed.fotoSobreMi} alt={e.nombre} loading="lazy" />
        </figure>
      ) : (
        <div>
          <p className="pf-kicker">Sobre mí</p>
          <h2>{e.nombre}</h2>
        </div>
      )}
      <div>
        {ed?.fotoSobreMi && (
          <>
            <p className="pf-kicker">Sobre mí</p>
            <h2>{e.nombre}</h2>
          </>
        )}
        <p className="pf-bio">{extra.bio}</p>
        {ed?.firma && <p className="pf-firma">{ed.firma}</p>}
      </div>
    </section>
  );

  const editorSec = ed?.editor && (
    <section key="editor" id="editor" className="pf-banda">
      <div className="pf-banda-fondo" aria-hidden style={{ backgroundImage: `url(${ed.editor.fondo ?? (fondoEditor ? publicUrl(fondoEditor.web_path) : '')})` }} />
      <div className="pf-banda-txt">
        <p className="pf-kicker">Editor para Lightroom</p>
        <h2>{ed.editor.nombre}</h2>
        <p className="pf-bajada">{ed.editor.bajada}</p>
        <div className="pf-ctas">
          <a href={`${base}/editor`} className="pf-btn">
            Conocer el editor
          </a>
        </div>
      </div>
    </section>
  );

  const contactoSec = (
    <section key="contacto" id="contacto" className="pf-sec pf-contacto">
      <div className="pf-contacto-txt">
        <p className="pf-kicker">Contacto</p>
        <h2>Contemos tu historia</h2>
        <p className="pf-bajada">Contame qué necesitás y para cuándo. Te respondo con disponibilidad y un presupuesto a tu medida.</p>
        <div className="pf-ctas">
          {wa && (
            <a href={wa} className="pf-btn pf-btn-2" target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
          )}
          {red && (
            <a href={red.href} className="pf-btn pf-btn-2" target="_blank" rel="noopener noreferrer">
              {red.instagram ? `Instagram ${red.texto}` : red.texto}
            </a>
          )}
        </div>
      </div>
      <FormConsulta
        fotografoId={e.id}
        servicios={servicios.map((s) => s.titulo)}
        inicial={servicios.some((s) => s.titulo === servicioPedido) ? servicioPedido! : ''}
        wa={wa}
      />
    </section>
  );

  // Editorial: oscuro / claro alternados. Clásico: el orden de siempre.
  const secciones = ed
    ? [trabajosSec, galeriaSec, editorSec, serviciosSec, sobreSec, opinionesSec, contactoSec]
    : [trabajosSec, galeriaSec, serviciosSec, opinionesSec, sobreSec, contactoSec];

  return (
    <div className="pf" data-theme="oscuro" data-estilo={ed ? 'editorial' : undefined}>
      <Barra>
        <a href={inicio} className="pf-logo">
          {e.nombre}
        </a>
        <nav aria-label="Secciones">
          {(conFotos.length > 0 || fotos.length > 0) && <a href="#trabajos">Trabajos</a>}
          {servicios.length > 0 && <a href="#servicios">Servicios</a>}
          {extra.bio && <a href="#sobre-mi">Sobre mí</a>}
          {ed?.editor && <a href={`${base}/editor`}>Editor</a>}
          <a href="#contacto">Contacto</a>
        </nav>
      </Barra>

      <section id="inicio" className="pf-hero">
        {portada && (
          <img className="pf-hero-img" src={publicUrl(portada.web_path)} alt="" width={portada.width} height={portada.height} fetchPriority="high" />
        )}
        <div className="pf-hero-txt">
          {ed && <p className="pf-kicker">Fotografía</p>}
          <h1>{e.nombre}</h1>
          <p className="pf-hero-sub">{cats.length ? cats.map((c) => c.nombre).join('  ·  ') : 'Fotografía'}</p>
          {ed ? (
            <div className="pf-ctas">
              {fotos.length > 0 && (
                <a href="#trabajos" className="pf-btn">
                  Ver trabajos
                </a>
              )}
              <a href={wa ?? '#contacto'} className="pf-btn pf-btn-2" {...(wa ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                Consultar fecha
              </a>
            </div>
          ) : (
            fotos.length > 0 && (
              <a href="#trabajos" className="pf-flecha">
                Ver trabajos
              </a>
            )
          )}
        </div>
      </section>

      {secciones}

      <footer className="pf-pie">
        <span>
          © {new Date().getFullYear()} {e.nombre}
        </span>
        <a href={siteUrl()}>
          Fotos en <span className="pf-punto" aria-hidden /> vivo
        </a>
      </footer>
    </div>
  );
}
