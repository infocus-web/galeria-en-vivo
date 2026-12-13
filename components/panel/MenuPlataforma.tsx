'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { salir } from '@/app/cuenta/actions';
import BotonNoche from '@/components/BotonNoche';

type Item = { href: string; texto: string; icono: string; badge?: number; exacto?: boolean };

// Íconos de trazo, todos con el mismo grosor
const I = {
  inicio: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  eventos: 'M4 5h16v14H4zM4 9h16M9 5v4M15 5v4',
  ventas: 'M3 7h18v10H3zM3 10h18M7 14h3',
  pedidos: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z',
  portfolio: 'M3 6h4l2-2h6l2 2h4v13H3zM12 16.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  contratos: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4',
  clientes: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19a5.5 5.5 0 0 1 11 0M16 11a3 3 0 1 0 0-6M15.5 13.6A5.5 5.5 0 0 1 21.5 19',
  estudio: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  ayuda: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01',
  fotografos: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M21.5 20a6.5 6.5 0 0 0-4-6',
  todos: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  drive: 'M8.5 3h7l6 10.5-3.5 6h-12l-3.5-6zM8.5 3l6 10.5H21.5M2.5 13.5L8.5 3M6 19.5l3.5-6',
  comisiones: 'M19 5L5 19M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  mas: 'M4 7h16M4 12h16M4 17h16',
  salir: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
};

function Ico({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export default function MenuPlataforma({
  estudio,
  logo,
  admin,
  pedidos,
  pendientes,
}: {
  estudio: string;
  logo: string | null;
  admin: boolean;
  pedidos: number;
  pendientes: number;
}) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);
  useEffect(() => setAbierto(false), [ruta]);
  useEffect(() => {
    if (!abierto) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [abierto]);

  const principal: Item[] = [
    { href: '/panel', texto: 'Inicio', icono: I.inicio, exacto: true },
    { href: '/panel/eventos', texto: 'Eventos', icono: I.eventos },
    { href: '/panel/ventas', texto: 'Ventas', icono: I.ventas },
    { href: '/panel/pedidos', texto: 'Pedidos', icono: I.pedidos, badge: pedidos },
  ];
  const cuenta: Item[] = [
    { href: '/panel/clientes', texto: 'Clientes', icono: I.clientes },
    { href: '/panel/portfolio', texto: 'Portfolio', icono: I.portfolio },
    { href: '/panel/contratos', texto: 'Contratos', icono: I.contratos },
    { href: '/panel/estudio', texto: 'Mi estudio', icono: I.estudio },
    { href: '/panel/ayuda', texto: 'Ayuda', icono: I.ayuda },
  ];
  const plataforma: Item[] = admin
    ? [
        { href: '/panel/plataforma', texto: 'Fotógrafos', icono: I.fotografos, badge: pendientes, exacto: true },
        { href: '/panel/plataforma/eventos', texto: 'Todos los eventos', icono: I.todos },
        { href: '/panel/plataforma/comisiones', texto: 'Comisiones', icono: I.comisiones },
        { href: '/panel/plataforma/drive', texto: 'Google Drive', icono: I.drive },
      ]
    : [];

  const activo = (it: Item) => (it.exacto ? ruta === it.href : ruta === it.href || ruta.startsWith(`${it.href}/`));
  // «Fotógrafos» también queda activo dentro de «Ver como»
  const activoFotografos = ruta.startsWith('/panel/plataforma/fotografos');

  const lista = (items: Item[]) =>
    items.map((it) => {
      const on = activo(it) || (it.texto === 'Fotógrafos' && activoFotografos);
      return (
        <Link key={it.href} href={it.href} className={`app-item${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
          <Ico d={it.icono} />
          <span>{it.texto}</span>
          {!!it.badge && <b className="app-badge">{it.badge}</b>}
        </Link>
      );
    });

  const contenido = (
    <>
      <nav className="app-grupo" aria-label="Principal">
        {lista(principal)}
      </nav>
      <nav className="app-grupo" aria-label="Cuenta">
        {lista(cuenta)}
      </nav>
      {admin && (
        <nav className="app-grupo" aria-labelledby="app-plataforma">
          <p className="app-grupo-tit" id="app-plataforma">
            Plataforma
          </p>
          {lista(plataforma)}
        </nav>
      )}
    </>
  );

  return (
    <>
      <aside className="app-lado">
        <Link href="/panel" className="app-marca">
          <span className="app-punto" aria-hidden />
          Fotos en vivo
        </Link>
        {contenido}
        <div className="app-pie">
          <Link href="/panel/estudio" className="app-yo">
            <span className="app-yo-logo">{logo ? <img src={logo} alt="" /> : estudio.slice(0, 1).toUpperCase()}</span>
            <span className="app-yo-txt">
              <b>{estudio}</b>
              <small>{admin ? 'Administrador' : 'Fotógrafo'}</small>
            </span>
          </Link>
          <BotonNoche enMenu />
          <form action={salir}>
            <button className="app-item app-salir">
              <Ico d={I.salir} />
              <span>Salir</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Celular: barra abajo con lo principal y «Más» para el resto */}
      <nav className="app-barra" aria-label="Principal">
        {principal.map((it) => {
          const on = activo(it);
          return (
            <Link key={it.href} href={it.href} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
              <span className="app-barra-ico">
                <Ico d={it.icono} />
                {!!it.badge && <b className="app-badge">{it.badge}</b>}
              </span>
              {it.texto}
            </Link>
          );
        })}
        <button type="button" onClick={() => setAbierto(true)} aria-expanded={abierto} className={abierto ? 'on' : ''}>
          <span className="app-barra-ico">
            <Ico d={I.mas} />
            {admin && pendientes > 0 && <b className="app-badge">{pendientes}</b>}
          </span>
          Más
        </button>
      </nav>

      {abierto && (
        <div className="app-hoja-capa" onClick={() => setAbierto(false)}>
          <div className="app-hoja" role="dialog" aria-modal="true" aria-label="Menú" onClick={(e) => e.stopPropagation()}>
            <span className="app-hoja-asa" aria-hidden />
            {contenido}
            <div className="app-pie">
              <BotonNoche enMenu />
              <form action={salir}>
                <button className="app-item app-salir">
                  <Ico d={I.salir} />
                  <span>Salir</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
