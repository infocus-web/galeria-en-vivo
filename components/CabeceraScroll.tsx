'use client';

import { useEffect } from 'react';

/** Cabecera de la portada: transparente arriba y sólida apenas se baja (marca .lp-nav con «solida»). */
export default function CabeceraScroll() {
  useEffect(() => {
    const nav = document.querySelector('.lp-nav');
    if (!nav) return;
    const ver = () => nav.classList.toggle('solida', window.scrollY > 20);
    ver();
    window.addEventListener('scroll', ver, { passive: true });
    return () => window.removeEventListener('scroll', ver);
  }, []);
  return null;
}
