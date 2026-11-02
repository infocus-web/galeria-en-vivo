'use client';

import { useRef } from 'react';

/** Botón grande sobre la foto de la portada: abre el video «Cómo funciona» en pantalla completa. */
export default function VideoPortada() {
  const dlg = useRef<HTMLDialogElement>(null);
  const vid = useRef<HTMLVideoElement>(null);

  const abrir = () => {
    dlg.current?.showModal();
    vid.current?.play().catch(() => {});
  };
  const cerrar = () => dlg.current?.close();

  return (
    <>
      <button type="button" className="lp-play" onClick={abrir} aria-label="Ver el video de cómo funciona (2 minutos)">
        <span className="lp-play-boton" aria-hidden>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5.5v13l11-6.5z" />
          </svg>
        </span>
        <span className="lp-play-txt">Mirá cómo funciona · 2 min</span>
      </button>
      <dialog
        ref={dlg}
        className="lp-play-dlg"
        onClose={() => vid.current?.pause()}
        onClick={(e) => e.target === dlg.current && cerrar()}
      >
        <button type="button" className="lp-play-cerrar" onClick={cerrar} aria-label="Cerrar video">
          ✕
        </button>
        <video ref={vid} controls playsInline preload="none" poster="/video/recorrido.jpg" width={1920} height={1080}>
          <source src="/video/recorrido.mp4" type="video/mp4" />
        </video>
      </dialog>
    </>
  );
}
