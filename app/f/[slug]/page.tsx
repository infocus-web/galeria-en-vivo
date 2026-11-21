import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { db, publicUrl, siteUrl } from '@/lib/server';
import { CATEGORIAS, estudioExtra, fotosPortfolio } from '@/lib/portfolio';
import { linkRed } from '@/lib/redes';
import { dominioDeSlug } from '@/lib/dominios';
import Galeria from './Galeria';
import './portfolio.css';

export const revalidate = 300;

type Estudio = { id: string; nombre: string; slug: string; whatsapp: string | null; instagram: string | null; logo_path: string | null };

const estudioPorSlug = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const { data } = await db()
    .from('fotografos')
    .select('id,nombre,slug,whatsapp,instagram,logo_path,estado')
    .eq('slug', slug)
    .maybeSingle();
  return data && data.estado !== 'suspendido' ? (data as Estudio) : null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const e = await estudioPorSlug(slug);
  if (!e) return { title: 'Portfolio' };
  const fotos = await fotosPortfolio(e.id);
  const desc = `Fotografía de eventos, retratos, retrato escolar y restauración — ${e.nombre}.`;
  return {
    title: `${e.nombre} · Portfolio`,
    description: desc,
    robots: { index: true, follow: true },
    alternates: { canonical: dominioDeSlug(e.slug) ? `https://${dominioDeSlug(e.slug)}` : `${siteUrl()}/f/${e.slug}` },
    openGraph: {
      title: e.nombre,
      description: desc,
      type: 'website',
      images: fotos[0] ? [{ url: publicUrl(fotos[0].web_path), width: fotos[0].width, height: fotos[0].height }] : undefined,
    },
  };
}

function waLink(numero: string) {
  let d = numero.replace(/\D/g, '');
  if (!d.startsWith('54')) d = `549${d.replace(/^0/, '')}`;
  return `https://wa.me/${d}?text=${encodeURIComponent('¡Hola! Vi tu portfolio y quería consultarte por un trabajo.')}`;
}

export default async function PortfolioPublico({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const e = await estudioPorSlug(slug);
  if (!e) notFound();
  const [fotos, extra] = await Promise.all([fotosPortfolio(e.id), estudioExtra(e.id)]);

  const cats = CATEGORIAS.filter((c) => fotos.some((f) => f.categoria === c.id)).map((c) => ({ id: c.id, nombre: c.nombre }));
  // Portada: la primera horizontal (la más reciente o destacada), o la primera que haya
  const portada = fotos.find((f) => f.width > f.height * 1.2) ?? fotos[0];
  const red = e.instagram ? linkRed(e.instagram) : null;
  const wa = e.whatsapp ? waLink(e.whatsapp) : null;
  const [primero, ...resto] = e.nombre.split(' ');

  return (
    <div className="pf" data-theme="oscuro">
      <header className="pf-nav">
        <a href="#inicio" className="pf-logo">
          {e.logo_path ? <img src={publicUrl(e.logo_path)} alt={e.nombre} /> : e.nombre}
        </a>
        <nav aria-label="Secciones">
          {fotos.length > 0 && <a href="#trabajos">Trabajos</a>}
          {extra.bio && <a href="#sobre-mi">Sobre mí</a>}
          <a href="#contacto">Contacto</a>
        </nav>
      </header>

      <section id="inicio" className="pf-hero">
        {portada && (
          <img
            className="pf-hero-img"
            src={publicUrl(portada.web_path)}
            alt=""
            width={portada.width}
            height={portada.height}
            fetchPriority="high"
          />
        )}
        <div className="pf-hero-txt">
          <p className="pf-kicker">Fotografía</p>
          <h1>
            {primero} {resto.length > 0 && <em>{resto.join(' ')}</em>}
          </h1>
          <p className="pf-bajada">{cats.length ? cats.map((c) => c.nombre).join(' · ') : 'Eventos · Retratos · Retrato escolar · Restauración'}</p>
          <div className="pf-ctas">
            {fotos.length > 0 && (
              <a href="#trabajos" className="pf-btn">
                Ver trabajos
              </a>
            )}
            {wa && (
              <a href={wa} className="pf-btn pf-btn-2" target="_blank" rel="noopener noreferrer">
                Consultar fecha
              </a>
            )}
          </div>
        </div>
      </section>

      {fotos.length > 0 ? (
        <section id="trabajos" className="pf-sec">
          <div className="pf-sec-cab">
            <p className="pf-kicker">Portfolio</p>
            <h2>Trabajos</h2>
          </div>
          <Galeria
            categorias={cats}
            fotos={fotos.map((f) => ({
              id: f.id,
              categoria: f.categoria,
              thumb: publicUrl(f.thumb_path),
              web: publicUrl(f.web_path),
              w: f.width,
              h: f.height,
            }))}
          />
        </section>
      ) : (
        <section id="trabajos" className="pf-sec">
          <p className="pf-vacio">Muy pronto, los trabajos.</p>
        </section>
      )}

      {extra.bio && (
        <section id="sobre-mi" className="pf-sec pf-sobre">
          <div>
            <p className="pf-kicker">Sobre mí</p>
            <h2>{e.nombre}</h2>
          </div>
          <p className="pf-bio">{extra.bio}</p>
        </section>
      )}

      <section id="contacto" className="pf-sec pf-contacto">
        <p className="pf-kicker">Contacto</p>
        <h2>Contemos tu historia</h2>
        <p className="pf-bajada">Escribime para consultar disponibilidad y armar un presupuesto a tu medida.</p>
        <div className="pf-ctas">
          {wa && (
            <a href={wa} className="pf-btn" target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
          )}
          {red && (
            <a href={red.href} className="pf-btn pf-btn-2" target="_blank" rel="noopener noreferrer">
              {red.instagram ? `Instagram ${red.texto}` : red.texto}
            </a>
          )}
        </div>
      </section>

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
