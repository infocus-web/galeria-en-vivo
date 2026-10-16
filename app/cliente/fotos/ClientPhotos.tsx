'use client';

import { useOptimistic, useState, useTransition } from 'react';
import { deleteForever, setHidden } from '../actions';

type P = { id: string; thumb: string; w: number; h: number; color: string; name: string; hidden: boolean };
type Change = { id: string; hidden?: boolean; deleted?: boolean };

export default function ClientPhotos({ photos }: { photos: P[] }) {
  const [, start] = useTransition();
  const [filtro, setFiltro] = useState<'todas' | 'visibles' | 'ocultas'>('todas');
  const [list, apply] = useOptimistic(photos, (cur: P[], c: Change) =>
    c.deleted ? cur.filter((p) => p.id !== c.id) : cur.map((p) => (p.id === c.id ? { ...p, hidden: !!c.hidden } : p))
  );

  const toggle = (p: P) =>
    start(async () => {
      apply({ id: p.id, hidden: !p.hidden });
      await setHidden(p.id, !p.hidden);
    });

  const borrar = (p: P) => {
    if (!confirm(`¿Borrar ${p.name} para siempre? No se puede deshacer.`)) return;
    start(async () => {
      apply({ id: p.id, deleted: true });
      await deleteForever(p.id);
    });
  };

  const shown = list.filter((p) => (filtro === 'todas' ? true : filtro === 'ocultas' ? p.hidden : !p.hidden));

  if (!list.length) return <p style={{ color: 'var(--muted)' }}>Todavía no hay fotos.</p>;

  return (
    <>
      <div className="cli-tabs" role="tablist">
        {(['todas', 'visibles', 'ocultas'] as const).map((f) => (
          <button key={f} role="tab" aria-selected={filtro === f} className={filtro === f ? 'on' : ''} onClick={() => setFiltro(f)}>
            {f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      <div className="cli-grid">
        {shown.map((p) => (
          <figure key={p.id} className={`cli-ph${p.hidden ? ' oculta' : ''}`}>
            <div className="cli-img" style={{ background: p.color, aspectRatio: `${p.w} / ${p.h}` }}>
              <img src={p.thumb} alt="" loading="lazy" />
              {p.hidden && <span className="cli-badge">Oculta</span>}
            </div>
            <figcaption>
              <button className="cli-b" onClick={() => toggle(p)}>
                {p.hidden ? 'Mostrar' : 'Ocultar'}
              </button>
              <button className="cli-b danger" onClick={() => borrar(p)}>
                Borrar
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}
