import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import { serviciosDe } from '@/lib/portfolio';
import { BorrarServicio, CargarSugeridos, FormServicio } from '../Formularios';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Servicios · Portfolio' };

export default async function Servicios() {
  const f = await requireFotografo();
  const servicios = await serviciosDe(f.id);

  return (
    <>
      {servicios.length === 0 && (
        <section className="pn-card" style={{ marginBottom: 16 }}>
          <h2>Empezá rápido</h2>
          <p className="app-bajada" style={{ marginTop: 0 }}>
            Cargo los 4 servicios de tu trabajo (eventos, retratos, escolar y restauración) con un texto de ejemplo, y después los ajustás.
            En la web no se muestran precios: cada servicio tiene un botón «Consultar».
          </p>
          <CargarSugeridos />
        </section>
      )}

      <section className="pn-card">
        <h2>Tus servicios · {servicios.length}</h2>
        {servicios.length > 0 ? (
          <div className="pf-items">
            {servicios.map((s) => (
              <article key={s.id} className="pf-item">
                <div className="pf-item-cab">
                  <div>
                    <b>{s.titulo}</b>
                    {s.descripcion && <small>{s.descripcion}</small>}
                  </div>
                  <BorrarServicio id={s.id} />
                </div>
                {s.incluye && <p>{s.incluye}</p>}
                <details className="pf-editar">
                  <summary>Editar</summary>
                  <FormServicio s={s} />
                </details>
              </article>
            ))}
          </div>
        ) : (
          <p className="app-bajada" style={{ margin: 0 }}>Sin servicios: la sección no aparece en tu web.</p>
        )}
      </section>

      <section className="pn-card" style={{ marginTop: 16 }}>
        <h2>Agregar un servicio</h2>
        <FormServicio />
      </section>
    </>
  );
}
