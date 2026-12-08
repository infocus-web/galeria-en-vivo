import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { publicUrl, siteUrl } from '@/lib/server';
import { CATEGORIAS, fotosPortfolio, trabajosDe } from '@/lib/portfolio';
import { dominioDeSlug } from '@/lib/dominios';
import { baseDe, estudioPorSlug, waLink } from '../../datos';
import Barra from '../../Barra';
import Galeria from '../../Galeria';
import { estiloDe } from '@/lib/estilos';
import '../../portfolio.css';
import '../../editorial.css';

async function cargar(slug: string, trabajo: string) {
  const e = await estudioPorSlug(slug);
  if (!e) return null;
  const [trabajos, fotos] = await Promise.all([trabajosDe(e.id), fotosPortfolio(e.id)]);
  // Solo trabajos con fotos, en el mismo orden que en la portada
  const visibles = trabajos.filter((t) => fotos.some((f) => f.trabajo_id === t.id));
  const i = visibles.findIndex((t) => t.slug === trabajo);
  if (i < 0) return null;
  const t = visibles[i];
  return {
    e,
    t,
    fotos: fotos.filter((f) => f.trabajo_id === t.id),
    anterior: visibles[i - 1] ?? null,
    // Al llegar al último vuelve al primero (si hay más de uno)
    siguiente: visibles.length > 1 ? (visibles[i + 1] ?? visibles[0]) : null,
  };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string; trabajo: string }> }): Promise<Metadata> {
  const { slug, trabajo } = await params;
  const d = await cargar(slug, trabajo);
  if (!d) return { title: 'Trabajo' };
  const dominio = dominioDeSlug(slug);
  const tapa = d.fotos.find((f) => f.width > f.height) ?? d.fotos[0];
  return {
    title: `${d.t.titulo} · ${d.e.nombre}`,
    description: d.t.descripcion?.slice(0, 160) || `${d.t.titulo}${d.t.lugar ? ` en ${d.t.lugar}` : ''}. Fotos de ${d.e.nombre}.`,
    robots: { index: true, follow: true },
    alternates: { canonical: dominio ? `https://${dominio}/t/${d.t.slug}` : `${siteUrl()}/f/${slug}/t/${d.t.slug}` },
    openGraph: { title: d.t.titulo, images: tapa ? [{ url: publicUrl(tapa.web_path), width: tapa.width, height: tapa.height }] : undefined },
  };
}

export default async function TrabajoPublico({ params }: { params: Promise<{ slug: string; trabajo: string }> }) {
  const { slug, trabajo } = await params;
  const [d, base] = await Promise.all([cargar(slug, trabajo), baseDe(slug)]);
  if (!d) notFound();
  const { e, t, fotos, siguiente } = d;
  const inicio = base || '/';
  const wa = e.whatsapp ? waLink(e.whatsapp, `¡Hola! Vi «${t.titulo}» en tu web y quería consultarte por un trabajo.`) : null;
  const tapa = fotos.find((f) => f.width > f.height * 1.2) ?? fotos[0];
  const fecha = t.fecha ? new Date(`${t.fecha}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

  return (
    <div className="pf" data-theme="oscuro" data-estilo={estiloDe(slug) ? 'editorial' : undefined}>
      <Barra>
        <a href={inicio} className="pf-logo">
          {e.nombre}
        </a>
        <nav aria-label="Secciones">
          <a href={`${inicio}#trabajos`}>Trabajos</a>
          <a href={`${inicio}#contacto`}>Contacto</a>
        </nav>
      </Barra>

      <section className="pf-hero pf-hero-trabajo">
        {tapa && <img className="pf-hero-img" src={publicUrl(tapa.web_path)} alt="" width={tapa.width} height={tapa.height} fetchPriority="high" />}
        <div className="pf-hero-txt">
          <p className="pf-hero-sub">{CATEGORIAS.find((c) => c.id === t.categoria)?.nombre}</p>
          <h1>{t.titulo}</h1>
          {(t.lugar || fecha) && <p className="pf-hero-sub">{[t.lugar, fecha].filter(Boolean).join('  ·  ')}</p>}
        </div>
      </section>

      <section className="pf-sec">
        {t.descripcion && <p className="pf-bio pf-historia">{t.descripcion}</p>}
        <Galeria
          categorias={[]}
          fotos={fotos.map((f) => ({ id: f.id, categoria: f.categoria, thumb: publicUrl(f.thumb_path), web: publicUrl(f.web_path), w: f.width, h: f.height, alt: `${t.titulo}, foto de ${e.nombre}` }))}
        />
      </section>

      <section className="pf-sec pf-siguiente">
        <div className="pf-ctas">
          <a href={`${inicio}#contacto`} className="pf-btn">
            Quiero algo así
          </a>
          {wa && (
            <a href={wa} className="pf-btn pf-btn-2" target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
          )}
        </div>
        {siguiente && (
          <a href={`${base}/t/${siguiente.slug}`} className="pf-sig">
            <small>Siguiente trabajo</small>
            <b>{siguiente.titulo} →</b>
          </a>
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
