import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import { publicUrl } from '@/lib/server';
import { CATEGORIAS, estudioExtra, fotosPortfolio, trabajosDe } from '@/lib/portfolio';
import SubirFotos from './SubirFotos';
import FotoAcciones from './FotoAcciones';
import FormBio from './FormBio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Portfolio · Fotos en vivo' };

export default async function PortfolioFotos() {
  const f = await requireFotografo();
  const [fotos, extra, trabajos] = await Promise.all([fotosPortfolio(f.id), estudioExtra(f.id), trabajosDe(f.id)]);
  const cats = CATEGORIAS.map((c) => ({ id: c.id, nombre: c.nombre }));
  const listaTrabajos = trabajos.map((t) => ({ id: t.id, titulo: t.titulo, categoria: t.categoria }));

  return (
    <>
      <section className="pn-card">
        <h2>Subir fotos</h2>
        <SubirFotos categorias={cats} trabajos={listaTrabajos} />
        <p className="app-bajada" style={{ margin: '12px 0 0', fontSize: 13 }}>
          Consejo: alcanza con 20 a 30 de tus mejores fotos. El nombre, logo, WhatsApp e Instagram salen de{' '}
          <a href="/panel/estudio">Mi estudio</a>.
        </p>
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
                Sin fotos. Esta categoría no aparece en tu web hasta que subas alguna.
              </p>
            ) : (
              <div className="pf-grilla">
                {deCat.map((p) => (
                  <figure key={p.id} className="pf-foto">
                    <img src={publicUrl(p.thumb_path)} alt="" loading="lazy" width={p.width} height={p.height} />
                    <FotoAcciones id={p.id} categoria={p.categoria} trabajoId={p.trabajo_id} categorias={cats} trabajos={listaTrabajos} />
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
    </>
  );
}
