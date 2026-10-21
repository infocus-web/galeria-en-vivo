'use client';

import { useEffect, useRef, useState } from 'react';

/** Lleva al formulario de nuevo evento y deja el cursor en el nombre. */
export function IrANuevo({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <a
      href="#nuevo-evento"
      className={className}
      onClick={(e) => {
        const caja = document.getElementById('nuevo-evento');
        if (!caja) return;
        e.preventDefault();
        // En Inicio el formulario es un diálogo que se abre encima; en Eventos, una caja al costado
        if (caja instanceof HTMLDialogElement) {
          caja.showModal();
          caja.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
          return;
        }
        caja.scrollIntoView({ behavior: 'smooth', block: 'center' });
        caja.classList.remove('ini-resalta');
        void caja.offsetWidth; // reinicia la animación si se toca dos veces
        caja.classList.add('ini-resalta');
        setTimeout(() => caja.querySelector<HTMLInputElement>('input[name="name"]')?.focus({ preventScroll: true }), 350);
      }}
    >
      {children}
    </a>
  );
}

/** Copia el link público de la galería, con confirmación breve en el mismo botón. */
export function CopiarLink({ link }: { link: string }) {
  const [ok, setOk] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <button
      type="button"
      className={`ini-mini${ok ? ' ok' : ''}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(link);
          setOk(true);
          clearTimeout(t.current);
          t.current = setTimeout(() => setOk(false), 1600);
        } catch {}
      }}
      aria-live="polite"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {ok ? (
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        ) : (
          <>
            <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" />
            <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" />
          </>
        )}
      </svg>
      {ok ? 'Copiado' : 'Copiar link'}
    </button>
  );
}

/** «Nuevo evento» como diálogo: se abre desde el botón azul y se cierra con Esc, la cruz o tocando afuera. */
export function DialogoNuevo({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <dialog
      id="nuevo-evento"
      ref={ref}
      className="ap-dialogo"
      aria-labelledby="nuevo-tit"
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="ap-dialogo-in">
        <div className="ap-dialogo-cab">
          <h2 id="nuevo-tit">Nuevo evento</h2>
          <button type="button" className="ap-cerrar" onClick={() => ref.current?.close()} aria-label="Cerrar">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <p className="ap-dialogo-txt">Ponele un nombre y listo: después cargás las fotos, el QR y, si querés, los precios.</p>
        {children}
      </div>
    </dialog>
  );
}
