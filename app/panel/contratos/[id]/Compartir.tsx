'use client';

import { useState } from 'react';
import { borrarContrato } from '../actions';

/** Barra para mandar el contrato: link, WhatsApp, correo, PDF y borrar (solo pendientes). */
export default function Compartir({
  id,
  link,
  mensaje,
  telefono,
  email,
  asunto,
  pendiente,
}: {
  id: string;
  link: string;
  mensaje: string;
  telefono: string;
  email: string;
  asunto: string;
  pendiente: boolean;
}) {
  const [copiado, setCopiado] = useState(false);
  let tel = telefono.replace(/\D/g, '');
  // Celular argentino sin código de país: 11 5555 5555 → 549 11 5555 5555
  if (tel && !tel.startsWith('54')) tel = `549${tel.replace(/^0/, '').replace(/^(\d{2,4})15/, '$1')}`;
  const wa = `https://wa.me/${tel}?text=${encodeURIComponent(mensaje)}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      window.prompt('Copiá el link:', link);
    }
  }

  return (
    <section className="pn-card no-imprimir" style={{ maxWidth: 820, margin: '0 auto 20px' }}>
      <div className="ctr-link">
        <code title={link}>{link}</code>
        <button type="button" className="btn ghost" onClick={copiar}>
          {copiado ? 'Copiado ✓' : 'Copiar link'}
        </button>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">
          Mandar por WhatsApp
        </a>
        {email && (
          <a className="btn ghost" href={`mailto:${email}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(mensaje)}`}>
            Mandar por correo
          </a>
        )}
        <button type="button" className="btn ghost" onClick={() => window.print()}>
          Descargar PDF
        </button>
        {pendiente && (
          <form
            action={borrarContrato.bind(null, id)}
            onSubmit={(e) => {
              if (!window.confirm('¿Borrar este contrato? No se puede deshacer.')) e.preventDefault();
            }}
            style={{ marginLeft: 'auto' }}
          >
            <button className="btn danger">Borrar</button>
          </form>
        )}
      </div>
      <p className="app-bajada" style={{ margin: '10px 0 0', fontSize: 13 }}>
        «Descargar PDF» abre la impresión: elegí <b>Guardar como PDF</b> como impresora.
      </p>
    </section>
  );
}
