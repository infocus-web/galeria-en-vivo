'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientPhoto } from '@/lib/server';

type Props = {
  slug: string;
  eventId: string;
  nombre: string;
  logo: string | null;
  qr: string;
  link: string;
  inicial: ClientPhoto[];
  segundos: number;
  venta: boolean;
};

/** Cada cuánto se pregunta si hay fotos nuevas, por si se corta el tiempo real. */
const POLL_MS = 10_000;
/** Si entra una foto nueva y la actual ya se vio este tiempo, se pasa a la nueva enseguida. */
const MIN_VISTA_MS = 3_000;

type Capa = { foto: ClientPhoto; nueva: boolean; key: number };

function precargar(url: string) {
  return new Promise<void>((ok) => {
    const img = new Image();
    img.onload = img.onerror = () => ok();
    img.src = url;
    img.decode?.().then(ok, ok);
  });
}

export default function Pantalla({ slug, eventId, nombre, logo, qr, link, inicial, segundos, venta }: Props) {
  const [fotos, setFotos] = useState<ClientPhoto[]>(inicial);
  const [capa, setCapa] = useState<Capa | null>(null);
  const [cursor, setCursor] = useState(true);
  const [completa, setCompleta] = useState(false);

  const fotosRef = useRef(fotos);
  fotosRef.current = fotos;
  const nuevasRef = useRef<string[]>([]); // ids recién llegadas, se muestran antes que el resto
  const vistasRef = useRef<Set<string>>(new Set()); // ya mostradas en esta vuelta
  const desdeRef = useRef(0); // cuándo se mostró la foto actual
  const actualRef = useRef<string | null>(null);
  const ocupadoRef = useRef(false);
  const keyRef = useRef(0);

  /** Elige la próxima: primero las nuevas; si no, una que no se haya visto en esta vuelta. */
  const elegir = useCallback((): { foto: ClientPhoto; nueva: boolean } | null => {
    const lista = fotosRef.current;
    if (!lista.length) return null;
    while (nuevasRef.current.length) {
      const id = nuevasRef.current.shift()!;
      const f = lista.find((p) => p.id === id);
      if (f) return { foto: f, nueva: true };
    }
    let pendientes = lista.filter((p) => !vistasRef.current.has(p.id) && p.id !== actualRef.current);
    if (!pendientes.length) {
      vistasRef.current.clear();
      pendientes = lista.filter((p) => p.id !== actualRef.current);
      if (!pendientes.length) pendientes = lista;
    }
    // Al azar, pero con más chances para las más recientes (la lista viene de la más nueva a la más vieja)
    const i = Math.floor(Math.pow(Math.random(), 1.6) * pendientes.length);
    return { foto: pendientes[i], nueva: false };
  }, []);

  const avanzar = useCallback(async () => {
    if (ocupadoRef.current) return;
    const prox = elegir();
    if (!prox) return;
    ocupadoRef.current = true;
    try {
      await precargar(prox.foto.web);
      vistasRef.current.add(prox.foto.id);
      actualRef.current = prox.foto.id;
      desdeRef.current = Date.now();
      setCapa({ ...prox, key: ++keyRef.current });
    } finally {
      ocupadoRef.current = false;
    }
  }, [elegir]);

  /** Llegan fotos (tiempo real o chequeo): se suman y pasan al frente de la cola. */
  const recibir = useCallback(
    (llegadas: ClientPhoto[]) => {
      const ya = new Set(fotosRef.current.map((p) => p.id));
      const nuevas = llegadas.filter((p) => !ya.has(p.id));
      if (!nuevas.length) return;
      nuevas.sort((a, b) => (a.at < b.at ? -1 : 1)); // en el orden en que se sacaron
      const lista = [...nuevas.slice().reverse(), ...fotosRef.current];
      fotosRef.current = lista;
      setFotos(lista);
      nuevasRef.current.push(...nuevas.map((p) => p.id));
      if (!actualRef.current || Date.now() - desdeRef.current >= MIN_VISTA_MS) avanzar();
    },
    [avanzar],
  );

  const quitar = useCallback((id: string) => {
    const lista = fotosRef.current.filter((p) => p.id !== id);
    fotosRef.current = lista;
    setFotos(lista);
    nuevasRef.current = nuevasRef.current.filter((x) => x !== id);
  }, []);

  // Pasa a la siguiente cada `segundos`
  useEffect(() => {
    if (venta) return;
    avanzar();
    const t = setInterval(() => {
      if (Date.now() - desdeRef.current >= segundos * 1000 - 50) avanzar();
    }, 500);
    return () => clearInterval(t);
  }, [avanzar, segundos, venta]);

  // Tiempo real (Supabase Broadcast), el mismo canal que usa la galería de los invitados
  useEffect(() => {
    let cancelado = false;
    let limpiar = () => {};
    (async () => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !key) return;
      const { createClient } = await import('@supabase/supabase-js');
      if (cancelado) return;
      const sb = createClient(url, key, { auth: { persistSession: false } });
      const ch = sb
        .channel(`galeria-${eventId}`)
        .on('broadcast', { event: 'foto' }, ({ payload }) => recibir([payload as ClientPhoto]))
        .on('broadcast', { event: 'borrada' }, ({ payload }) => quitar((payload as { id: string }).id))
        .on('broadcast', { event: 'reemplazada' }, ({ payload }) => {
          const p = payload as ClientPhoto;
          const lista = fotosRef.current.map((f) => (f.id === p.id ? p : f));
          fotosRef.current = lista;
          setFotos(lista);
        })
        .on('broadcast', { event: 'evento' }, ({ payload }) => {
          if ((payload as { active?: boolean }).active === false) window.location.reload();
        })
        .subscribe();
      limpiar = () => {
        sb.removeChannel(ch);
      };
    })();
    return () => {
      cancelado = true;
      limpiar();
    };
  }, [eventId, recibir, quitar]);

  // Respaldo: pregunta cada 10 s si hay fotos nuevas o borradas
  useEffect(() => {
    let ocupado = false;
    const chequear = async () => {
      if (ocupado) return;
      ocupado = true;
      try {
        const newest = fotosRef.current.reduce((m, p) => (p.at > m ? p.at : m), '');
        const r = await fetch(`/api/e/${slug}/fotos${newest ? `?after=${encodeURIComponent(newest)}` : ''}`, { cache: 'no-store' });
        if (r.status === 404) return window.location.reload();
        if (!r.ok) return;
        const data = (await r.json()) as { photos: ClientPhoto[]; recentIds: string[] };
        if (data.photos.length) recibir(data.photos);
        const ids = new Set(data.recentIds);
        const ultimo = data.recentIds[data.recentIds.length - 1];
        const corte = fotosRef.current.find((p) => p.id === ultimo);
        if (corte) fotosRef.current.filter((p) => p.at >= corte.at && !ids.has(p.id)).forEach((p) => quitar(p.id));
      } catch {
        /* sin señal: se reintenta */
      } finally {
        ocupado = false;
      }
    };
    const t = setInterval(chequear, POLL_MS);
    window.addEventListener('online', chequear);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', chequear);
    };
  }, [slug, recibir, quitar]);

  // Pantalla siempre encendida mientras está abierta
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const pedir = async () => {
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl && document.visibilityState === 'visible') lock = await wl.request('screen');
      } catch {}
    };
    pedir();
    document.addEventListener('visibilitychange', pedir);
    return () => {
      document.removeEventListener('visibilitychange', pedir);
      lock?.release().catch(() => {});
    };
  }, []);

  // El cursor se esconde si no se mueve el mouse
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const mover = () => {
      setCursor(true);
      clearTimeout(t);
      t = setTimeout(() => setCursor(false), 2500);
    };
    mover();
    window.addEventListener('mousemove', mover);
    const onFs = () => setCompleta(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      clearTimeout(t);
      window.removeEventListener('mousemove', mover);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, []);

  const pantallaCompleta = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  // Teclas: F = pantalla completa, flecha derecha / espacio = siguiente
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'f' || e.key === 'F') pantallaCompleta();
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        avanzar();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [avanzar, pantallaCompleta]);

  const marca = (
    <div className="pv-marca">
      {logo ? <img src={logo} alt={nombre} className="pv-logo" /> : <span className="pv-nombre">{nombre}</span>}
    </div>
  );

  // Eventos en venta o sin fotos todavía: QR grande
  if (venta || !fotos.length) {
    return (
      <main className={`pv-wrap pv-vacia${cursor ? '' : ' pv-sin-cursor'}`} onDoubleClick={pantallaCompleta}>
        {venta && fotos.length > 0 && (
          <div className="pv-mosaico" aria-hidden>
            {fotos.slice(0, 40).map((p) => (
              <img key={p.id} src={p.thumb} alt="" style={{ background: p.color }} />
            ))}
          </div>
        )}
        <section className="pv-centro">
          {logo ? <img src={logo} alt={nombre} className="pv-logo-grande" /> : <h1 className="pv-titulo">{nombre}</h1>}
          <div className="pv-qr-grande" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="pv-cta-grande">{venta ? 'Escaneá y elegí tus fotos' : 'Escaneá: las fotos aparecen acá en vivo'}</p>
          <p className="pv-url">{link}</p>
        </section>
        {!completa && cursor && (
          <button type="button" className="pv-btn" onClick={pantallaCompleta}>
            Pantalla completa
          </button>
        )}
      </main>
    );
  }

  return (
    <main className={`pv-wrap${cursor ? '' : ' pv-sin-cursor'}`} onDoubleClick={pantallaCompleta}>
      {capa && (
        <figure key={capa.key} className="pv-foto" style={{ ['--dur' as string]: `${segundos + 2}s` }}>
          <img className="pv-fondo" src={capa.foto.thumb} alt="" aria-hidden />
          <img className="pv-img" src={capa.foto.web} alt="" />
          {capa.nueva && <span className="pv-nueva">Recién sacada</span>}
        </figure>
      )}

      {marca}

      <aside className="pv-qr">
        <div className="pv-qr-svg" dangerouslySetInnerHTML={{ __html: qr }} />
        <div>
          <p className="pv-cta">Escaneá y llevate tus fotos</p>
          <p className="pv-url">{link}</p>
        </div>
      </aside>

      {!completa && cursor && (
        <button type="button" className="pv-btn" onClick={pantallaCompleta}>
          Pantalla completa
        </button>
      )}
    </main>
  );
}
