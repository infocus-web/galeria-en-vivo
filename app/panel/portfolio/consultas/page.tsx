import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import { consultasDe } from '@/lib/portfolio';
import { AccionesConsulta } from '../Formularios';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Consultas · Portfolio' };

function waLink(numero: string, nombre: string) {
  let d = numero.replace(/\D/g, '');
  if (!d.startsWith('54')) d = `549${d.replace(/^0/, '')}`;
  return `https://wa.me/${d}?text=${encodeURIComponent(`¡Hola ${nombre.split(' ')[0]}! Te escribo por tu consulta en mi web.`)}`;
}

export default async function Consultas() {
  const f = await requireFotografo();
  const consultas = await consultasDe(f.id);

  return (
    <section className="pn-card">
      <h2>Consultas desde tu web · {consultas.length}</h2>
      <p className="app-bajada" style={{ marginTop: 0 }}>
        Cada consulta también te llega por correo a {f.email}.
      </p>
      {consultas.length === 0 ? (
        <p className="app-bajada" style={{ margin: 0 }}>Todavía no llegó ninguna.</p>
      ) : (
        <div className="pf-items">
          {consultas.map((c) => (
            <article key={c.id} className={`pf-item${c.leida ? '' : ' nueva'}`}>
              <div className="pf-item-cab">
                <div>
                  <b>
                    {c.nombre} {!c.leida && <span className="pn-tag on">Nueva</span>}
                  </b>
                  <small>
                    {new Date(c.creado_en).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', dateStyle: 'medium', timeStyle: 'short' })}
                    {c.servicio && ` · ${c.servicio}`}
                    {c.fecha_evento && ` · para el ${new Date(`${c.fecha_evento}T12:00:00`).toLocaleDateString('es-AR')}`}
                  </small>
                </div>
                <AccionesConsulta id={c.id} leida={c.leida} />
              </div>
              {c.mensaje && <p>{c.mensaje}</p>}
              <div className="row">
                {c.telefono && (
                  <a className="btn" href={waLink(c.telefono, c.nombre)} target="_blank" rel="noopener noreferrer">
                    Responder por WhatsApp
                  </a>
                )}
                {c.email && (
                  <a className="btn ghost" href={`mailto:${c.email}?subject=${encodeURIComponent(`Tu consulta a ${f.nombre}`)}`}>
                    Responder por correo
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
