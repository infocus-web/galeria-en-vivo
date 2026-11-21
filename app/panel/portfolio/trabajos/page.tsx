import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import { publicUrl } from '@/lib/server';
import { CATEGORIAS, fotosPortfolio, trabajosDe } from '@/lib/portfolio';
import { AccionesTrabajo, FormTrabajo } from '../Formularios';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Trabajos · Portfolio' };

export default async function Trabajos() {
  const f = await requireFotografo();
  const [trabajos, fotos] = await Promise.all([trabajosDe(f.id), fotosPortfolio(f.id)]);
  const cats = CATEGORIAS.map((c) => ({ id: c.id, nombre: c.nombre }));

  return (
    <>
      <section className="pn-card">
        <h2>Nuevo trabajo</h2>
        <p className="app-bajada" style={{ marginTop: 0 }}>
          Cada fiesta o sesión como un álbum con su título, lugar y fotos. Después subí las fotos en la pestaña <b>Fotos</b> eligiendo este
          trabajo.
        </p>
        <FormTrabajo categorias={cats} />
      </section>

      <section className="pn-card" style={{ marginTop: 16 }}>
        <h2>Tus trabajos · {trabajos.length}</h2>
        {trabajos.length === 0 ? (
          <p className="app-bajada" style={{ margin: 0 }}>Todavía no armaste ninguno.</p>
        ) : (
          <div className="pf-items">
            {trabajos.map((t) => {
              const deT = fotos.filter((p) => p.trabajo_id === t.id);
              return (
                <article key={t.id} className="pf-item">
                  <div className="pf-item-cab">
                    <div>
                      <b>{t.titulo}</b>
                      <small>
                        {CATEGORIAS.find((c) => c.id === t.categoria)?.nombre}
                        {t.lugar && ` · ${t.lugar}`}
                        {t.fecha && ` · ${new Date(`${t.fecha}T12:00:00`).toLocaleDateString('es-AR')}`} · {deT.length} fotos
                        {deT.length === 0 && ' (no se muestra hasta que tenga fotos)'}
                      </small>
                    </div>
                    <AccionesTrabajo id={t.id} />
                  </div>
                  {deT.length > 0 && (
                    <div className="pf-mini">
                      {deT.slice(0, 10).map((p) => (
                        <img key={p.id} src={publicUrl(p.thumb_path)} alt="" loading="lazy" />
                      ))}
                    </div>
                  )}
                  <details className="pf-editar">
                    <summary>Editar datos</summary>
                    <FormTrabajo t={t} categorias={cats} />
                  </details>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
