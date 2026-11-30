'use client';

import { useCallback, useOptimistic, useState, useTransition } from 'react';
import { Lightbox } from '@/app/e/[slug]/Gallery';
import { deleteForever, sendPrintOrder, setHidden, setPrintOptions, setToPrint } from '../actions';

type P = {
  id: string;
  thumb: string;
  web: string;
  tomada: string | null;
  at: string;
  w: number;
  h: number;
  color: string;
  name: string;
  hidden: boolean;
  toPrint: boolean;
  size: string;
  qty: number;
};
type Change = { id: string; hidden?: boolean; toPrint?: boolean; deleted?: boolean; size?: string; qty?: number };
type Filtro = 'todas' | 'visibles' | 'ocultas' | 'imprimir';

export default function ClientPhotos({
  photos,
  eventName,
  sizes,
}: {
  photos: P[];
  eventName: string;
  sizes: string[];
}) {
  const [sending, setSending] = useState(false);
  const [sentMsg, setSentMsg] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [, start] = useTransition();
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [open, setOpen] = useState<number | null>(null);
  const [list, apply] = useOptimistic(photos, (cur: P[], c: Change) =>
    c.deleted
      ? cur.filter((p) => p.id !== c.id)
      : cur.map((p) =>
          p.id === c.id
            ? {
                ...p,
                ...(c.hidden !== undefined && { hidden: c.hidden }),
                ...(c.toPrint !== undefined && { toPrint: c.toPrint }),
                ...(c.size !== undefined && { size: c.size }),
                ...(c.qty !== undefined && { qty: c.qty }),
              }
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
      apply(p.toPrint ? { id: p.id, toPrint: false } : { id: p.id, toPrint: true, qty: 1, size: sizes[0] });
      await setToPrint(p.id, !p.toPrint);
    });

  const opciones = (p: P, size: string, qty: number) =>
    start(async () => {
      apply({ id: p.id, size, qty });
      await setPrintOptions(p.id, size, qty);
    });

  const enviar = async () => {
    setSending(true);
    const r = await sendPrintOrder();
    setSending(false);
    setReviewing(false);
    setSentMsg(r.ok ? `¡Listo! El pedido #${r.number} llegó al laboratorio. Lo ves abajo en «Pedidos enviados».` : r.error);
    if (r.ok) setFiltro('todas');
  };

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
  const nCopias = list.filter((p) => p.toPrint).reduce((a, p) => a + p.qty, 0);
  const elegidas = list.filter((p) => p.toPrint);
  const porTamano = sizes
    .map((s) => [s, elegidas.filter((p) => p.size === s).reduce((a, p) => a + p.qty, 0)] as const)
    .filter(([, n]) => n > 0);
  const closeViewer = useCallback(() => setOpen(null), []);

  if (!list.length) return <p style={{ color: 'var(--muted)' }}>Todavía no hay fotos.</p>;

  const tabs: [Filtro, string][] = [
    ['todas', 'Todas'],
    ['visibles', 'Visibles'],
    ['ocultas', 'Ocultas'],
    ['imprimir', `Seleccionadas${nPrint ? ` (${nPrint})` : ''}`],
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

      {sentMsg && nPrint === 0 && <p className="cli-ok">{sentMsg}</p>}
      {nPrint > 0 && (
        <div className="cli-order">
          <div>
            <b>{nPrint}</b> {nPrint === 1 ? 'foto' : 'fotos'} · <b>{nCopias}</b> {nCopias === 1 ? 'copia' : 'copias'} para
            imprimir
          </div>
          <div className="row">
            {filtro !== 'imprimir' && (
              <button className="cli-b" onClick={() => setFiltro('imprimir')}>
                Revisar pedido
              </button>
            )}
            <button className="cli-b on" onClick={() => setReviewing(true)} disabled={sending}>
              Enviar al laboratorio
            </button>
          </div>
        </div>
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
              {p.toPrint && (
                <span className="cli-badge pr">
                  ✓ {p.size} × {p.qty}
                </span>
              )}
            </button>
          </figure>
        ))}
      </div>

      {open !== null && shown[Math.min(open, shown.length - 1)] && (
        <Lightbox
          photos={shown}
          index={Math.min(open, shown.length - 1)}
          setIndex={setOpen}
          onClose={closeViewer}
          allowDownload={false}
          allowShare={false}
          eventName={eventName}
          extra={(cp) => {
            const p = list.find((x) => x.id === cp.id);
            if (!p) return null;
            return (
              <div className="lb-cli">
                <div className="lb-cli-print">
                  <button className={`lb-sel${p.toPrint ? ' quitar' : ''}`} onClick={() => togglePrint(p)}>
                    {p.toPrint ? '✕ Quitar selección' : 'Seleccionar para imprimir'}
                  </button>
                  {p.toPrint && (
                    <div className="lb-qty">
                      <button onClick={() => opciones(p, p.size, Math.max(1, p.qty - 1))} aria-label="Menos">
                        −
                      </button>
                      <span>{p.qty}</span>
                      <button onClick={() => opciones(p, p.size, Math.min(99, p.qty + 1))} aria-label="Más">
                        +
                      </button>
                    </div>
                  )}
                </div>
                {p.toPrint && (
                  <div className="lb-tam" role="radiogroup" aria-label="Tamaño de la copia">
                    <span className="lb-tam-t">Tamaño</span>
                    {sizes.map((s) => (
                      <button
                        key={s}
                        role="radio"
                        aria-checked={p.size === s}
                        className={p.size === s ? 'on' : ''}
                        onClick={() => opciones(p, s, p.qty)}
                      >
                        {s.replace(/x/i, '×')}
                      </button>
                    ))}
                  </div>
                )}
                <div className="lb-cli-more">
                  <button className="lb-mini" onClick={() => toggleHidden(p)}>
                    {p.hidden ? 'Mostrar en la galería' : 'Ocultar de la galería'}
                  </button>
                  <button className="lb-mini danger" onClick={() => borrar(p)}>
                    Borrar
                  </button>
                </div>
              </div>
            );
          }}
        />
      )}
      {reviewing && (
        <div className="cli-modal" role="dialog" aria-modal="true" onClick={() => !sending && setReviewing(false)}>
          <div className="cli-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3>Vista previa del pedido</h3>
            <p className="cli-modal-sum">
              <b>{elegidas.length}</b> {elegidas.length === 1 ? 'foto' : 'fotos'} · <b>{nCopias}</b>{' '}
              {nCopias === 1 ? 'copia' : 'copias'}
            </p>
            <div className="cli-modal-sizes">
              {porTamano.map(([s, n]) => (
                <span key={s}>
                  {n} × {s} cm
                </span>
              ))}
            </div>
            <div className="cli-modal-list">
              {elegidas.map((p) => (
                <div key={p.id} className="cli-modal-row">
                  <img src={p.thumb} alt="" />
                  <span className="n">{p.name}</span>
                  <span>{p.size} cm</span>
                  <span className="q">× {p.qty}</span>
                  <button className="cli-modal-x" onClick={() => togglePrint(p)} aria-label={`Quitar ${p.name}`}>
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <div className="cli-modal-actions">
              <button className="cli-b" onClick={() => setReviewing(false)} disabled={sending}>
                Volver a editar
              </button>
              <button className="cli-b on" onClick={enviar} disabled={sending}>
                {sending ? 'Enviando…' : 'Confirmar y enviar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
