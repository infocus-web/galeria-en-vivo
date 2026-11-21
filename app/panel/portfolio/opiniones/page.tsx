import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import { opinionesDe } from '@/lib/portfolio';
import { BorrarOpinion, FormOpinion } from '../Formularios';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Opiniones · Portfolio' };

export default async function Opiniones() {
  const f = await requireFotografo();
  const opiniones = await opinionesDe(f.id);

  return (
    <>
      <section className="pn-card">
        <h2>Agregar una opinión</h2>
        <p className="app-bajada" style={{ marginTop: 0 }}>
          Copiá lo que te escribieron tus clientes por WhatsApp o por mail (con su permiso). Con el nombre y la inicial del apellido alcanza.
        </p>
        <FormOpinion />
      </section>

      <section className="pn-card" style={{ marginTop: 16 }}>
        <h2>Opiniones · {opiniones.length}</h2>
        {opiniones.length === 0 ? (
          <p className="app-bajada" style={{ margin: 0 }}>Sin opiniones: la sección no aparece en tu web.</p>
        ) : (
          <div className="pf-items">
            {opiniones.map((o) => (
              <article key={o.id} className="pf-item">
                <div className="pf-item-cab">
                  <div>
                    <b>{o.nombre}</b>
                    {o.evento && <small>{o.evento}</small>}
                  </div>
                  <BorrarOpinion id={o.id} />
                </div>
                <p>«{o.texto}»</p>
                <details className="pf-editar">
                  <summary>Editar</summary>
                  <FormOpinion o={o} />
                </details>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
