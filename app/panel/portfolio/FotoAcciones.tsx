'use client';

import { useTransition } from 'react';
import { asignarTrabajo, borrarFotoPortfolio, destacarFotoPortfolio, moverFotoPortfolio } from './actions';

type Cat = { id: string; nombre: string };
type Tr = { id: string; titulo: string };

export default function FotoAcciones({
  id,
  categoria,
  trabajoId,
  categorias,
  trabajos,
}: {
  id: string;
  categoria: string;
  trabajoId: string | null;
  categorias: Cat[];
  trabajos: Tr[];
}) {
  const [pending, start] = useTransition();
  return (
    <figcaption className={`pf-acc${pending ? ' ocupado' : ''}`}>
      <select
        aria-label="Mover a otra categoría"
        value={categoria}
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value;
          start(() => moverFotoPortfolio(id, v));
        }}
      >
        {categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </select>
      {trabajos.length > 0 && (
        <select
          className="pf-sel-trabajo"
          aria-label="Trabajo"
          value={trabajoId ?? ''}
          disabled={pending}
          onChange={(e) => {
            const v = e.target.value;
            start(() => asignarTrabajo(id, v));
          }}
        >
          <option value="">Sin trabajo</option>
          {trabajos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.titulo}
            </option>
          ))}
        </select>
      )}
      <button type="button" title="Pasar al principio" disabled={pending} onClick={() => start(() => destacarFotoPortfolio(id))}>
        ↑ Primera
      </button>
      <button
        type="button"
        className="pf-borrar"
        disabled={pending}
        onClick={() => {
          if (window.confirm('¿Borrar esta foto del portfolio?')) start(() => borrarFotoPortfolio(id));
        }}
      >
        Borrar
      </button>
    </figcaption>
  );
}
