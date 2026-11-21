import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import { publicUrl, siteUrl } from '@/lib/server';
import { CATEGORIAS, estudioExtra, fotosPortfolio } from '@/lib/portfolio';
import { dominioDeSlug } from '@/lib/dominios';
import SubirFotos from './SubirFotos';
import FotoAcciones from './FotoAcciones';
import FormBio from './FormBio';
import '../contratos/contratos.css';
import './portfolio-panel.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Portfolio · Fotos en vivo' };

export default async function Portfolio() {
  const f = await requireFotografo();
  const [fotos, extra] = await Promise.all([fotosPortfolio(f.id), estudioExtra(f.id)]);
  const dominio = dominioDeSlug(f.slug);
  const link = dominio ? `https://${dominio}` : `${siteUrl()}/f/${f.slug}`;

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Portfolio</h1>
          <p className="app-bajada">Tu web de trabajos. Mostrala en Instagram, en WhatsApp o en tus presupuestos.</p>
        </div>
        <a href={`/f/${f.slug}`} target="_blank" rel="noopener" className="btn">
          Ver mi portfolio
        </a>
      </div>

      <section className="pn-card pf-link">
        <h2>Tu link</h2>
        <code>{link}</code>
        <p className="app-bajada" style={{ margin: 0 }}>
          El nombre ({f.nombre}), el logo, el WhatsApp y el Instagram salen de <a href="/panel/estudio">Mi estudio</a>: si los cambiás ahí, se
          cambian solos en el portfolio.
        </p>
      </section>

      <section className="pn-card" style={{ marginTop: 16 }}>
        <h2>Subir fotos</h2>
        <SubirFotos categorias={CATEGORIAS.map((c) => ({ id: c.id, nombre: c.nombre }))} />
      </section>

      {CATEGORIAS.map((cat) => {
        const deCat = fotos.filter((x) => x.categoria === cat.id);
        return (
          <section key={cat.id} className="pn-card" style={{ marginTop: 16 }}>
            <h2>
              {cat.nombre} · {deCat.length}
            </h2>
            {deCat.length === 0 ? (
              <p className="app-bajada" style={{ margin: 0 }}>
                Sin fotos. Esta categoría no aparece en tu portfolio hasta que subas alguna.
              </p>
            ) : (
              <div className="pf-grilla">
                {deCat.map((p) => (
                  <figure key={p.id} className="pf-foto">
                    <img src={publicUrl(p.thumb_path)} alt="" loading="lazy" width={p.width} height={p.height} />
                    <FotoAcciones id={p.id} categoria={p.categoria} categorias={CATEGORIAS.map((c) => ({ id: c.id, nombre: c.nombre }))} />
                  </figure>
                ))}
              </div>
            )}
          </section>
        );
      })}

      <section className="pn-card" style={{ marginTop: 16 }}>
        <h2>Sobre mí</h2>
        <FormBio bio={extra.bio ?? ''} />
      </section>
    </main>
  );
}
