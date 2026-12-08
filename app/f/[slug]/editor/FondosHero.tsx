'use client';

import { useEffect, useState } from 'react';

export type FotoFondo = { src: string; chico?: string; pos?: string; brillo?: number };

const POR_FOTO_MS = 6500;

/**
 * Fondo de la portada del editor: varias fotos que se van fundiendo, con un acercamiento lento.
 * Al principio solo carga la primera; el resto entra después de que terminó de cargar la página.
 */
export default function FondosHero({ fotos }: { fotos: FotoFondo[] }) {
  const [cargada, setCargada] = useState(false);
  const [actual, setActual] = useState(0);
  const [anterior, setAnterior] = useState(-1);

  useEffect(() => {
    const listo = () => setCargada(true);
    if (document.readyState === 'complete') listo();
    else window.addEventListener('load', listo, { once: true });
    return () => window.removeEventListener('load', listo);
  }, []);

  useEffect(() => {
    if (!cargada || fotos.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      setActual((i) => {
        setAnterior(i);
        return (i + 1) % fotos.length;
      });
    }, POR_FOTO_MS);
    return () => clearInterval(t);
  }, [cargada, fotos.length]);

  return (
    <div className="pf-ed-fondos" aria-hidden>
      {fotos.map((f, k) =>
        k === 0 || cargada ? (
          <img
            key={f.src}
            className={`pf-ed-fondo${k === actual ? ' activa' : ''}${k === anterior ? ' saliendo' : ''}`}
            src={f.src}
            srcSet={f.chico ? `${f.chico} 1280w, ${f.src} 2560w` : undefined}
            sizes="100vw"
            alt=""
            decoding="async"
            fetchPriority={k === 0 ? 'high' : 'low'}
            style={{ objectPosition: f.pos ?? '50% 50%', filter: `brightness(${f.brillo ?? 0.9}) saturate(.95)` }}
          />
        ) : null,
      )}
    </div>
  );
}
