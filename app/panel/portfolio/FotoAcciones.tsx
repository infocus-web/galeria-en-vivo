'use client';

import { useTransition } from 'react';
import { borrarFotoPortfolio, destacarFotoPortfolio, moverFotoPortfolio } from './actions';

type Cat = { id: string; nombre: string };

export default function FotoAcciones({ id, categoria, categorias }: { id: string; categoria: string; categorias: Cat[] }) {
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
