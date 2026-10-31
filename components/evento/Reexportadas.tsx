'use client';

import { useState, useTransition } from 'react';
import { resolverReexportada } from '@/app/admin/actions';

export type Reexportada = { id: string; name: string; antes: string | null; despues: string };

type Accion = 'reemplazar' | 'nueva' | 'descartar';

/**
 * Fotos que se volvieron a exportar con el mismo número de cámara (retocadas).
 * Quedan en espera: los invitados siguen viendo la original hasta que el fotógrafo elige.
 */
export default function Reexportadas({ items }: { items: Reexportada[] }) {
  if (!items.length) return null;
  return (
    <section className="pn-card rx" style={{ marginBottom: 18 }} aria-labelledby="rx-titulo">
      <h2 id="rx-titulo" style={{ margin: 0 }}>
        Fotos retocadas en espera · {items.length}
      </h2>
      <p className="rx-txt">
        Volviste a exportar {items.length === 1 ? 'esta foto' : 'estas fotos'} con el mismo número de cámara. Los invitados siguen
        viendo la original hasta que elijas.
      </p>
      <div className="rx-lista">
        {items.map((it) => (
          <Fila key={it.id} it={it} />
        ))}
      </div>
    </section>
  );
}

function Fila({ it }: { it: Reexportada }) {
  const [pending, start] = useTransition();
  const [hecha, setHecha] = useState<Accion | null>(null);
  const [error, setError] = useState('');

  const elegir = (accion: Accion) => {
    setError('');
    const form = new FormData();
    form.set('id', it.id);
    form.set('accion', accion);
    start(async () => {
      try {
        await resolverReexportada(form);
        setHecha(accion);
      } catch {
        setError('No se pudo. Probá de nuevo.');
      }
    });
  };

  if (hecha)
    return (
      <p className="rx-hecha" role="status">
        {it.name}:{' '}
        {hecha === 'reemplazar' ? 'reemplazada en la galería.' : hecha === 'nueva' ? 'sumada como foto nueva.' : 'descartada.'}
      </p>
    );

  return (
    <div className="rx-fila" aria-busy={pending}>
      <div className="rx-par">
        <figure>
          {it.antes ? <img src={it.antes} alt={`${it.name}, versión publicada`} loading="lazy" /> : <div className="rx-vacia" />}
          <figcaption>Publicada</figcaption>
        </figure>
        <figure className="nueva">
          <img src={it.despues} alt={`${it.name}, versión retocada`} loading="lazy" />
          <figcaption>Retocada</figcaption>
        </figure>
      </div>
      <div className="rx-acc">
        <b>{it.name}</b>
        <div className="rx-btns">
          <button className="btn fp-chico" onClick={() => elegir('reemplazar')} disabled={pending}>
            Reemplazar original
          </button>
          <button className="btn ghost fp-chico" onClick={() => elegir('nueva')} disabled={pending}>
            Subir como nueva
          </button>
          <button className="rx-desc" onClick={() => elegir('descartar')} disabled={pending}>
            Descartar
          </button>
        </div>
        {pending && <span className="rx-nota">Guardando…</span>}
        {error && (
          <span className="err" role="alert">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
