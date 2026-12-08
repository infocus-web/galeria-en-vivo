'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Foto = { id: string; categoria: string; thumb: string; web: string; w: number; h: number; alt?: string };
type Cat = { id: string; nombre: string };

/** limite: cuántas fotos se ven antes de «Ver todas» (sin límite, se ven todas). */
export default function Galeria({ fotos, categorias, limite }: { fotos: Foto[]; categorias: Cat[]; limite?: number }) {
  const [filtro, setFiltro] = useState<string>('todas');
  const [todas, setTodas] = useState(false);
  const [abierta, setAbierta] = useState<number | null>(null);
  const toque = useRef<number | null>(null);
  const visibles = filtro === 'todas' ? fotos : fotos.filter((f) => f.categoria === filtro);

  const mover = useCallback(
    (d: number) => setAbierta((i) => (i === null ? i : (i + d + visibles.length) % visibles.length)),
    [visibles.length],
  );

  useEffect(() => {
    if (abierta === null) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierta(null);
      if (e.key === 'ArrowRight') mover(1);
      if (e.key === 'ArrowLeft') mover(-1);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', k);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', k);
    };
  }, [abierta, mover]);

  // Precarga la siguiente para que el paso sea instantáneo
  useEffect(() => {
    if (abierta === null || visibles.length < 2) return;
    const img = new Image();
    img.src = visibles[(abierta + 1) % visibles.length].web;
  }, [abierta, visibles]);

  const actual = abierta !== null ? visibles[abierta] : null;
  const cortar = !!limite && !todas && visibles.length > limite;

  return (
    <>
      {categorias.length > 1 && (
        <div className="pf-filtros" role="tablist" aria-label="Categorías">
          {[{ id: 'todas', nombre: 'Todas' }, ...categorias].map((c) => (
            <button key={c.id} role="tab" aria-selected={filtro === c.id} className={filtro === c.id ? 'on' : ''} onClick={() => setFiltro(c.id)}>
              {c.nombre}
            </button>
          ))}
        </div>
      )}

      <div className="pf-mosaico">
        {(cortar ? visibles.slice(0, limite) : visibles).map((f, i) => (
          <button key={f.id} className="pf-pieza" onClick={() => setAbierta(i)} aria-label="Ver foto en grande">
            <img src={f.thumb} alt={f.alt ?? ''} width={f.w} height={f.h} loading={i < 6 ? 'eager' : 'lazy'} decoding="async" />
          </button>
        ))}
      </div>
      {cortar && (
        <div className="pf-mas">
          <button type="button" className="pf-btn pf-btn-2" onClick={() => setTodas(true)}>
            Ver todas ({visibles.length})
          </button>
        </div>
      )}

      {actual && (
        <div
          className="pf-visor"
          role="dialog"
          aria-modal="true"
          aria-label="Foto ampliada"
          onClick={() => setAbierta(null)}
          onTouchStart={(e) => (toque.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (toque.current === null) return;
            const dx = e.changedTouches[0].clientX - toque.current;
            if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1);
            toque.current = null;
          }}
        >
          <img key={actual.id} src={actual.web} alt={actual.alt ?? ''} width={actual.w} height={actual.h} onClick={(e) => e.stopPropagation()} />
          <button className="pf-visor-x" onClick={() => setAbierta(null)} aria-label="Cerrar">
            ✕
          </button>
          {visibles.length > 1 && (
            <>
              <button className="pf-visor-ant" onClick={(e) => (e.stopPropagation(), mover(-1))} aria-label="Anterior">
                ‹
              </button>
              <button className="pf-visor-sig" onClick={(e) => (e.stopPropagation(), mover(1))} aria-label="Siguiente">
                ›
              </button>
              <span className="pf-visor-n">
                {abierta! + 1} / {visibles.length}
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
}
