'use client';

import { useEffect, useState } from 'react';

/**
 * Botón «Noche / Día» de la plataforma (inicio, cuenta, panel, admin).
 * Guarda la elección en el navegador. En la galería del invitado y el cartel no se muestra
 * (el CSS lo oculta fuera de .lp .ct .pn .login).
 */
/** `enMenu`: versión para el menú de la plataforma (en vez del botón flotante). */
export default function BotonNoche({ enMenu = false }: { enMenu?: boolean }) {
  const [noche, setNoche] = useState(false);

  useEffect(() => {
    setNoche(document.documentElement.dataset.modo === 'noche');
  }, []);

  const cambiar = () => {
    const n = !noche;
    setNoche(n);
    if (n) document.documentElement.dataset.modo = 'noche';
    else delete document.documentElement.dataset.modo;
    try {
      localStorage.setItem('modo', n ? 'noche' : 'dia');
    } catch {
      // sin almacenamiento: vale solo para esta visita
    }
  };

  return (
    <button type="button" className={enMenu ? 'app-item app-modo' : 'modo-btn'} onClick={cambiar} aria-pressed={noche} aria-label={noche ? 'Pasar a modo día' : 'Pasar a modo noche'}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {noche ? (
          <path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
        ) : (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        )}
      </svg>
      <span className="modo-txt">{enMenu ? (noche ? 'Modo día' : 'Modo noche') : noche ? 'Día' : 'Noche'}</span>
    </button>
  );
}
