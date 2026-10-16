'use client';

import { useCallback, useOptimistic, useState, useTransition } from 'react';
import { Lightbox } from '@/app/e/[slug]/Gallery';
import { deleteForever, setHidden, setToPrint } from '../actions';

type P = {
  id: string;
  thumb: string;
  web: string;
  at: string;
  w: number;
  h: number;
  color: string;
  name: string;
  hidden: boolean;
  toPrint: boolean;
};
type Change = { id: string; hidden?: boolean; toPrint?: boolean; deleted?: boolean };
type Filtro = 'todas' | 'visibles' | 'ocultas' | 'imprimir';

export default function ClientPhotos({ photos, eventName }: { photos: P[]; eventName: string }) {
  const [, start] = useTransition();
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [open, setOpen] = useState<number | null>(null);
  const [list, apply] = useOptimistic(photos, (cur: P[], c: Change) =>
    c.deleted
      ? cur.filter((p) => p.id !== c.id)
      : cur.map((p) =>
          p.id === c.id
            ? { ...p, ...(c.hidden !== undefined && { hidden: c.hidden }), ...(c.toPrint !== undefined && { toPrint: c.toPrint }) }
            : p
        )
  );

  const toggleHidden = (p: P) =>
    start(async () => {
      apply({ id: p.id, hidden: !p.hidden });
      await setHidden(p.id, !p.hidden);
    });

  const togglePrint = (p: P) =>
    start(async () => {
      apply({ id: p.id, toPrint: !p.toPrint });
      await setToPrint(p.id, !p.toPrint);
    });

  const borrar = (p: P) => {
    if (!confirm(`¿Borrar ${p.name} para siempre? No se puede deshacer.`)) return;
    start(async () => {
      apply({ id: p.id, deleted: true });
      await deleteForever(p.id);
    });
  };

  const shown = list.filter((p) =>
    filtro === 'todas' ? true : filtro === 'ocultas' ? p.hidden : filtro === 'imprimir' ? p.toPrint : !p.hidden
  );
  const nPrint = list.filter((p) => p.toPrint).length;
  const closeViewer = useCallback(() => setOpen(null), []);

  if (!list.length) return <p style={{ color: 'var(--muted)' }}>Todavía no hay fotos.</p>;

  const tabs: [Filtro, string][] = [
    ['todas', 'Todas'],
    ['visibles', 'Visibles'],
    ['ocultas', 'Ocultas'],
    ['imprimir', `Para imprimir${nPrint ? ` (${nPrint})` : ''}`],
  ];

  return (
    <>
      <div className="cli-tabs" role="tablist">
        {tabs.map(([f, label]) => (
          <button key={f} role="tab" aria-selected={filtro === f} className={filtro === f ? 'on' : ''} onClick={() => setFiltro(f)}>
            {label}
          </button>
        ))}
      </div>

      {filtro === 'imprimir' && nPrint > 0 && (
        <p className="cli-help" style={{ marginTop: -4 }}>
          Elegiste <b>{nPrint}</b> {nPrint === 1 ? 'foto' : 'fotos'} para imprimir. El fotógrafo ya ve tu selección.
        </p>
      )}
      {shown.length === 0 && <p style={{ color: 'var(--muted)' }}>No hay fotos en esta vista.</p>}

      <div className="cli-grid">
        {shown.map((p, i) => (
          <figure key={p.id} className={`cli-ph${p.hidden ? ' oculta' : ''}${p.toPrint ? ' print' : ''}`}>
            <button
              className="cli-img"
              style={{ background: p.color, aspectRatio: `${p.w} / ${p.h}` }}
              onClick={() => setOpen(i)}
              aria-label={`Ver ${p.name} en grande`}
            >
              <img src={p.thumb} alt="" loading="lazy" />
              {p.hidden && <span className="cli-badge">Oculta</span>}
              {p.toPrint && <span className="cli-badge pr">Imprimir</span>}
            </button>
            <figcaption>
              <button className={`cli-b wide${p.toPrint ? ' on' : ''}`} onClick={() => togglePrint(p)}>
                {p.toPrint ? '✓ Para imprimir' : 'Imprimir'}
              </button>
              <button className="cli-b" onClick={() => toggleHidden(p)}>
                {p.hidden ? 'Mostrar' : 'Ocultar'}
              </button>
              <button className="cli-b danger" onClick={() => borrar(p)}>
                Borrar
              </button>
            </figcaption>
          </figure>
        ))}
      </div>

      {open !== null && shown[open] && (
        <Lightbox
          photos={shown}
          index={open}
          setIndex={setOpen}
          onClose={closeViewer}
          allowDownload={false}
          allowShare={false}
          eventName={eventName}
          extra={(cp) => {
            const p = list.find((x) => x.id === cp.id);
            if (!p) return null;
            return (
              <>
                <button className={`lb-btn${p.toPrint ? ' main' : ''}`} onClick={() => togglePrint(p)}>
                  {p.toPrint ? '✓ Para imprimir' : 'Imprimir'}
                </button>
                <button className="lb-btn" onClick={() => toggleHidden(p)}>
                  {p.hidden ? 'Mostrar' : 'Ocultar'}
                </button>
              </>
            );
          }}
        />
      )}
    </>
  );
}
