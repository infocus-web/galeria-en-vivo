'use client';

import { useEffect, useState } from 'react';

/** Barra de arriba: transparente sobre la foto de portada, con fondo oscuro al bajar. */
export default function Barra({ children }: { children: React.ReactNode }) {
  const [abajo, setAbajo] = useState(false);
  useEffect(() => {
    const f = () => setAbajo(window.scrollY > 60);
    f();
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);
  return <header className={`pf-nav${abajo ? ' abajo' : ''}`}>{children}</header>;
}
