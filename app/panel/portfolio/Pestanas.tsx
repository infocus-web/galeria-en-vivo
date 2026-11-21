'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/panel/portfolio', texto: 'Fotos' },
  { href: '/panel/portfolio/trabajos', texto: 'Trabajos' },
  { href: '/panel/portfolio/servicios', texto: 'Servicios' },
  { href: '/panel/portfolio/opiniones', texto: 'Opiniones' },
  { href: '/panel/portfolio/consultas', texto: 'Consultas' },
];

export default function Pestanas({ consultas }: { consultas: number }) {
  const ruta = usePathname();
  return (
    <nav className="pf-tabs" aria-label="Secciones del portfolio">
      {TABS.map((t) => {
        const on = ruta === t.href;
        return (
          <Link key={t.href} href={t.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
            {t.texto}
            {t.texto === 'Consultas' && consultas > 0 && <b className="app-badge">{consultas}</b>}
          </Link>
        );
      })}
    </nav>
  );
}
