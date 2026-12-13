'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientPhoto, TipoLupa } from '@/lib/server';
import { compararCaptura, compararManual } from '@/lib/exif';
import { montarLupa, type LupaMontada } from '@/lib/lupaNitida';
import { BarraCarrito, BotonVisor, MarcaTile, PanelCarrito, VentaCabecera, useCarrito, type VentaInfo } from './Carrito';
import { BarraCompartir, BotonSeleccionar, CheckTile, GuardarLink, useSeleccion } from './Compartir';
import BuscarSelfie from './Selfie';

type Props = {
  slug: string;
  eventId: string;
  name: string;
  subtitle: string | null;
  logo: string | null;
  cover: string | null;
  theme: 'oscuro' | 'claro' | 'celeste';
  allowDownload: boolean;
  allowShare: boolean;
  initial: ClientPhoto[];
  /** 'asc' = de la primera a la última (por hora de captura); 'desc' = más nuevas arriba; 'manual' = el orden que armó el fotógrafo */
  order?: 'asc' | 'desc' | 'manual';
  /** Marca del fotógrafo dueño del evento (crédito discreto al pie) */
  credito?: { nombre: string; logo: string | null; whatsapp: string | null; color?: string | null; red?: { href: string; texto: string } | null } | null;
  /** Evento en venta: precios y si el fotógrafo ya puede cobrar */
  venta?: VentaInfo | null;
  /** Link compartido con algunas fotos (?fotos=id,id): se muestran solo esas */
  compartidas?: string[] | null;
  /** Hay caras analizadas: se ofrece «Encontrá tus fotos con una selfie» */
  selfie?: boolean;
};

/** Link de WhatsApp: números argentinos sin código de país pasan a 549… */
function waLink(numero: string) {
  let d = numero.replace(/\D/g, '');
  if (!d.startsWith('54')) d = `549${d.replace(/^0/, '')}`;
  return `https://wa.me/${d}`;
}

function Credito({
  nombre,
  logo,
  whatsapp,
  color,
  red,
}: {
  nombre: string;
  logo: string | null;
  whatsapp: string | null;
  color?: string | null;
  red?: { href: string; texto: string } | null;
}) {
  return (
    <p className="g-credito" style={color ? ({ '--marca': color } as React.CSSProperties) : undefined}>
      <span className="g-credito-de">Fotos de</span>
      {logo ? <img src={logo} alt={nombre} /> : <b>{nombre}</b>}
      {whatsapp && (
        <a className="g-credito-wa" href={waLink(whatsapp)} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
      )}
      {red && (
        <a className="g-credito-wa" href={red.href} target="_blank" rel="noreferrer">
          {red.texto}
        </a>
      )}
    </p>
  );
}

const PAGE = 60;
const POLL_MS = 15000;

function colsFor(w: number) {
  if (w < 640) return 2;
  if (w < 1024) return 3;
  if (w < 1500) return 4;
  return 5;
}

/** Ordena (más nuevas primero) y saca repetidas por id o por número de cámara. */

function merge(incoming: ClientPhoto[], prev: ClientPhoto[], asc = false, manual = false) {
  const seen = new Set<string>();
  const out: ClientPhoto[] = [];
  for (const p of [...incoming, ...prev]) {
    const k = p.name || p.id;
    if (seen.has(p.id) || seen.has(k)) continue;
    seen.add(p.id);
    seen.add(k);
    out.push(p);
  }
  // De la primera a la última: por hora de captura (las dos cámaras quedan intercaladas)
  if (manual) return out.sort(compararManual);
  if (asc) return out.sort(compararCaptura);
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/**
 * Masonry estable: se arma desde la foto más vieja a la más nueva, cada una en la
 * columna más corta, y después cada columna se muestra al revés. Así una foto nueva
 * aparece arriba de UNA columna y el resto de la grilla no se reacomoda.
 */
function layout(photos: ClientPhoto[], cols: number, asc = false) {
  if (asc) {
    // En orden: cada foto en la columna más corta, de arriba hacia abajo
    const h = new Array(cols).fill(0);
    const cs: ClientPhoto[][] = Array.from({ length: cols }, () => []);
    for (const p of photos) {
      let c = 0;
      for (let k = 1; k < cols; k++) if (h[k] < h[c] - 0.001) c = k;
      cs[c].push(p);
      h[c] += p.h / p.w + 0.03;
    }
    return cs;
  }
  const heights = new Array(cols).fill(0);
  const columns: ClientPhoto[][] = Array.from({ length: cols }, () => []);
  for (let i = photos.length - 1; i >= 0; i--) {
    const p = photos[i];
    let c = 0;
    for (let k = 1; k < cols; k++) if (heights[k] < heights[c] - 0.001) c = k;
    columns[c].push(p);
    heights[c] += p.h / p.w + 0.03;
  }
  return columns.map((c) => c.reverse());
}

export default function Gallery(props: Props) {
  const { slug, eventId, name, subtitle, logo, cover, theme } = props;
  // El orden manual se muestra como «de la primera a la última»: las nuevas se suman al final
  const manual = props.order === 'manual';
  const asc = props.order === 'asc' || manual;
  const [photos, setPhotos] = useState<ClientPhoto[]>(() => merge(props.initial, [], asc, manual));
  const [pending, setPending] = useState<ClientPhoto[]>([]);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [cols, setCols] = useState(2);
  const [limit, setLimit] = useState(PAGE);
  const [live, setLive] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [settings, setSettings] = useState({
    allowDownload: props.allowDownload,
    allowShare: props.allowShare,
  });

  const venta = props.venta ?? null;
  const carrito = useCarrito(eventId, venta?.precios ?? [], venta?.entrega);
  const [verCarrito, setVerCarrito] = useState(false);
  const cerrarCarrito = useCallback(() => setVerCarrito(false), []);

  // Seleccionar varias fotos y mandarlas a alguien (en todas las galerías)
  const seleccion = useSeleccion();
  // Link compartido: muestra solo las fotos que le mandaron
  const [filtro, setFiltro] = useState<Set<string> | null>(() =>
    props.compartidas?.length ? new Set(props.compartidas) : null
  );
  // El filtro vino de la búsqueda por selfie (cambia el texto)
  const [filtroSelfie, setFiltroSelfie] = useState(false);
  const verMias = useCallback((ids: string[]) => {
    setFiltro(new Set(ids));
    setFiltroSelfie(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  const verTodas = useCallback(() => {
    setFiltroSelfie(false);
    setFiltro(null);
    history.replaceState(history.state, '', location.pathname);
    window.scrollTo({ top: 0 });
  }, []);

  const photosRef = useRef(photos);
  photosRef.current = photos;
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  // Columnas según el ancho de pantalla
  useEffect(() => {
    const set = () => setCols(colsFor(window.innerWidth));
    set();
    window.addEventListener('resize', set);
    return () => window.removeEventListener('resize', set);
  }, []);

  const applyNow = useCallback((items: ClientPhoto[]) => {
    if (!items.length) return;
    setPhotos((prev) => merge(items, prev, asc, manual));
    setFreshIds((prev) => {
      const n = new Set(prev);
      items.forEach((p) => n.add(p.id));
      return n;
    });
  }, []);

  /** Llega una foto nueva: si el invitado está arriba entra directo, si no se avisa con la pastilla. */
  const receive = useCallback(
    (items: ClientPhoto[]) => {
      const known = new Set(photosRef.current.map((p) => p.name || p.id));
      pendingRef.current.forEach((p) => known.add(p.name || p.id));
      const nuevas = items.filter((p) => !known.has(p.name || p.id));
      if (!nuevas.length) return;
      // En orden ascendente las nuevas van al final: se agregan sin mover nada
      if (asc || (window.scrollY < 300 && open === null)) applyNow(nuevas);
      else setPending((prev) => merge(nuevas, prev, asc, manual));
    },
    [applyNow, open]
  );
  const receiveRef = useRef(receive);
  receiveRef.current = receive;

  const remove = useCallback((id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setPending((prev) => prev.filter((p) => p.id !== id));
  }, []);

  /** Una foto se reemplazó por su versión retocada: cambia la imagen en el mismo lugar. */
  const replace = useCallback((p: ClientPhoto) => {
    const cambiar = (list: ClientPhoto[]) => list.map((x) => (x.id === p.id ? { ...x, ...p, at: x.at } : x));
    setPhotos(cambiar);
    setPending(cambiar);
  }, []);

  /**
   * Pide al servidor la versión actual de unas fotos: se reemplazaron por su versión retocada
   * mientras este celular no escuchaba (o la imagen vieja ya no existe).
   */
  const pedidas = useRef(new Set<string>());
  const actualizar = useCallback(
    async (ids: string[]) => {
      const faltan = ids.filter((id) => !pedidas.current.has(id)).slice(0, 50);
      if (!faltan.length) return;
      faltan.forEach((id) => pedidas.current.add(id));
      try {
        const r = await fetch(`/api/e/${slug}/fotos?ids=${faltan.join(',')}`, { cache: 'no-store' });
        if (!r.ok) return;
        const data = (await r.json()) as { photos: ClientPhoto[] };
        data.photos.forEach((p) => replace(p));
      } catch {
        /* sin señal: se reintenta en el próximo chequeo */
      } finally {
        // No se vuelve a pedir la misma foto enseguida (por si falla en loop)
        setTimeout(() => faltan.forEach((id) => pedidas.current.delete(id)), 10000);
      }
    },
    [slug, replace]
  );
  const actualizarRef = useRef(actualizar);
  actualizarRef.current = actualizar;

  const flushPending = useCallback(() => {
    const items = pendingRef.current;
    if (!items.length) return;
    setPending([]);
    applyNow(items);
  }, [applyNow]);

  // Si vuelve arriba solo, se muestran las fotos que esperaban
  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY < 120 && pendingRef.current.length && open === null) flushPending();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [flushPending, open]);

  // Tiempo real (Supabase Broadcast). Se carga después de pintar para no demorar la primera vista.
  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};
    (async () => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !key) return;
      const { createClient } = await import('@supabase/supabase-js');
      if (cancelled) return;
      const sb = createClient(url, key, { auth: { persistSession: false } });
      const ch = sb
        .channel(`galeria-${eventId}`)
        .on('broadcast', { event: 'foto' }, ({ payload }) => receiveRef.current([payload as ClientPhoto]))
        .on('broadcast', { event: 'borrada' }, ({ payload }) => remove((payload as { id: string }).id))
        .on('broadcast', { event: 'reemplazada' }, ({ payload }) => replace(payload as ClientPhoto))
        .on('broadcast', { event: 'evento' }, ({ payload }) => {
          const s = payload as { allowDownload: boolean; allowShare: boolean; active: boolean };
          if (s.active === false) window.location.reload();
          setSettings({ allowDownload: s.allowDownload, allowShare: s.allowShare });
        })
        .subscribe((status) => setLive(status === 'SUBSCRIBED'));
      cleanup = () => {
        sb.removeChannel(ch);
      };
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [eventId, remove, replace]);

  // Respaldo: cada 15 s (y al volver a la pestaña) pregunta si hay novedades
  useEffect(() => {
    let busy = false;
    const poll = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const all = [...pendingRef.current, ...photosRef.current];
        const newest = all.reduce((m, p) => (p.at > m ? p.at : m), '');
        const r = await fetch(`/api/e/${slug}/fotos${newest ? `?after=${encodeURIComponent(newest)}` : ''}`, {
          cache: 'no-store',
        });
        if (r.status === 404) return window.location.reload();
        if (!r.ok) return;
        const data = (await r.json()) as {
          photos: ClientPhoto[];
          recentIds: string[];
          recentWeb?: string[];
          settings: { allowDownload: boolean; allowShare: boolean };
        };
        if (data.photos.length) receiveRef.current(data.photos);
        setSettings(data.settings);
        // Detectar fotos borradas desde el panel
        const ids = new Set(data.recentIds);
        const lastId = data.recentIds[data.recentIds.length - 1];
        const cur = photosRef.current;
        const cut = cur.find((p) => p.id === lastId);
        if (cut) cur.filter((p) => p.at >= cut.at && !ids.has(p.id)).forEach((p) => remove(p.id));
        else if (data.recentIds.length === 0) cur.forEach((p) => remove(p.id));
        // Fotos reemplazadas por su versión retocada mientras no llegaba el aviso en vivo
        if (data.recentWeb) {
          const webDe = new Map(cur.map((p) => [p.id, p.web]));
          const viejas = data.recentIds.filter((id, i) => {
            const w = webDe.get(id);
            const actual = data.recentWeb![i];
            return !!w && !!actual && !w.includes(actual);
          });
          if (viejas.length) actualizarRef.current(viejas);
        }
      } catch {
        /* sin señal: se reintenta en el próximo ciclo */
      } finally {
        busy = false;
      }
    };
    const t = setInterval(poll, POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && poll();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', poll);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', poll);
    };
  }, [slug, remove]);

  // Carga progresiva de miniaturas al scrollear
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (e) => e[0].isIntersecting && setLimit((l) => Math.min(l + PAGE, photosRef.current.length + PAGE)),
      { rootMargin: '1200px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const shown = useMemo(() => (filtro ? photos.filter((p) => filtro.has(p.id)) : photos), [photos, filtro]);
  const rank = useMemo(() => {
    const m = new Map<string, number>();
    shown.forEach((p, i) => m.set(p.id, i));
    return m;
  }, [shown]);
  const columns = useMemo(() => layout(shown, cols, asc), [shown, cols, asc]);

  const total = photos.length + pending.length;
  const closeViewer = useCallback(() => setOpen(null), []);
  const porId = useMemo(() => new Map([...photos, ...pending].map((p) => [p.id, p])), [photos, pending]);

  // Si el fotógrafo borró una foto que estaba en el carrito, se saca sola
  const { quitarNoDisponibles } = carrito;
  useEffect(() => {
    if (venta) quitarNoDisponibles((id) => porId.has(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [porId]);
  const precioFoto = venta?.precios.find((p) => p.tipo === 'foto')?.precio ?? null;

  // Si el fotógrafo borró una foto elegida para compartir, se saca sola
  const { quitarNoDisponibles: quitarDeSeleccion, aviso, setAviso, modo: seleccionando, salir: salirSeleccion } = seleccion;
  useEffect(() => {
    quitarDeSeleccion((id) => porId.has(id));
  }, [porId, quitarDeSeleccion]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 2600);
    return () => clearTimeout(t);
  }, [aviso, setAviso]);
  // Escape sale de la selección
  useEffect(() => {
    if (!seleccionando) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && open === null && salirSeleccion();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [seleccionando, salirSeleccion, open]);
  // Se adjuntan los archivos si el evento deja descargar o compartir (en venta va el link)
  const compartirArchivos = !venta && (settings.allowDownload || settings.allowShare);

  return (
    <main
      className={`g-wrap${venta && !carrito.vacio ? ' con-carrito' : ''}${seleccion.modo ? ' seleccionando' : ''}`}
      data-theme={theme}
    >
      <GuardarLink slug={slug} nombre={name} />
      <header className="g-head">
        {cover ? (
          <>
            <img className="g-cover" src={cover} alt={name} fetchPriority="high" />
            <h1 className="sr-only">{name}</h1>
          </>
        ) : (
          <>
            {logo && <img className="g-logo" src={logo} alt="" />}
            <h1 className="g-title">{name}</h1>
            {subtitle && <p className="g-sub">{subtitle}</p>}
          </>
        )}
        <span className="g-live" aria-live="polite">
          <span className={`g-dot${live ? '' : ' off'}`} />
          {live ? 'En vivo' : 'Conectando'} · {total} {total === 1 ? 'foto' : 'fotos'}
        </span>
        {venta && <VentaCabecera venta={venta} total={total} carrito={carrito} abrir={() => setVerCarrito(true)} />}
        {filtro ? (
          <p className="gs-filtro">
            {filtroSelfie
              ? `Encontramos ${shown.length} ${shown.length === 1 ? 'foto tuya' : 'fotos tuyas'}`
              : `Te compartieron ${shown.length} ${shown.length === 1 ? 'foto' : 'fotos'}`}
            <button onClick={verTodas}>Ver todas las fotos</button>
          </p>
        ) : (
          photos.length > 0 && (
            <>
              {props.selfie && <BuscarSelfie slug={slug} onEncontradas={verMias} />}
              <BotonSeleccionar seleccion={seleccion} />
            </>
          )
        )}
      </header>

      <button
        className={`g-pill${pending.length && !filtro ? ' show' : ''}`}
        onClick={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
          flushPending();
        }}
        aria-hidden={!pending.length}
        tabIndex={pending.length ? 0 : -1}
      >
        ↑ {pending.length} {pending.length === 1 ? 'foto nueva' : 'fotos nuevas'}
      </button>

      {photos.length === 0 ? (
        <p className="g-empty">Las fotos van a aparecer acá a medida que se vayan sacando.</p>
      ) : shown.length === 0 ? (
        <p className="g-empty">Estas fotos ya no están en la galería.</p>
      ) : (
        <section className="g-grid">
          {columns.map((col, ci) => (
            <div className="g-col" key={ci}>
              {col
                .filter((p) => (rank.get(p.id) ?? 0) < limit)
                .map((p) => (
                  <Tile
                    key={p.id}
                    p={p}
                    fresh={freshIds.has(p.id)}
                    eager={(rank.get(p.id) ?? 99) < cols * 2}
                    onOpen={() => (seleccion.modo ? seleccion.alternar(p.id) : setOpen(rank.get(p.id) ?? 0))}
                    onStale={() => actualizar([p.id])}
                    marca={
                      seleccion.modo ? (
                        <CheckTile elegida={seleccion.set.has(p.id)} numero={seleccion.sel.indexOf(p.id) + 1} />
                      ) : venta ? (
                        <MarcaTile elegida={carrito.sel.has(p.id)} onClick={() => carrito.alternar(p.id)} />
                      ) : undefined
                    }
                  />
                ))}
            </div>
          ))}
        </section>
      )}
      <div ref={sentinel} className="g-sentinel" />
      {(photos.length > 0 || props.credito) && (
        <footer className="g-foot">
          {photos.length > 0 && <span>{name}</span>}
          {props.credito && <Credito {...props.credito} />}
        </footer>
      )}

      {open !== null && shown[open] && (
        <Lightbox
          photos={shown}
          index={open}
          setIndex={setOpen}
          onClose={closeViewer}
          allowDownload={settings.allowDownload}
          allowShare={settings.allowShare}
          eventName={name}
          lupa={venta ? venta.lupa : 'no'}
          slug={slug}
          onStale={(id) => actualizar([id])}
          extra={venta ? (p) => <BotonVisor elegida={carrito.sel.has(p.id)} precio={precioFoto} onClick={() => carrito.alternar(p.id)} /> : undefined}
        />
      )}

      {venta && !seleccion.modo && <BarraCarrito carrito={carrito} abrir={() => setVerCarrito(true)} />}
      <BarraCompartir seleccion={seleccion} fotos={porId} slug={slug} evento={name} archivos={compartirArchivos} />
      {aviso && <div className="toast">{aviso}</div>}
      {venta && verCarrito && (
        <PanelCarrito slug={slug} venta={venta} carrito={carrito} fotos={porId} total={total} cerrar={cerrarCarrito} />
      )}
    </main>
  );
}

function Tile({
  p,
  fresh,
  eager,
  onOpen,
  onStale,
  marca,
}: {
  p: ClientPhoto;
  fresh: boolean;
  eager: boolean;
  onOpen: () => void;
  onStale?: () => void;
  marca?: React.ReactNode;
}) {
  const [ok, setOk] = useState(false);
  const boton = (
    <button
      className={`g-tile${fresh ? ' nuevo' : ''}`}
      style={{ aspectRatio: `${p.w} / ${p.h}`, background: p.color }}
      onClick={onOpen}
      aria-label="Ver foto"
    >
      <img
        src={p.thumb}
        alt=""
        width={p.w}
        height={p.h}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        // @ts-expect-error fetchpriority todavía no está tipado en todas las versiones
        fetchpriority={eager ? 'high' : 'auto'}
        className={ok ? 'ok' : ''}
        onLoad={() => setOk(true)}
        onError={onStale}
        ref={(el) => {
          if (el?.complete && el.naturalWidth) setOk(true);
        }}
      />
    </button>
  );
  if (!marca) return boton;
  return (
    <div className="g-tilew">
      {boton}
      {marca}
    </div>
  );
}

/* ───────────── Visor a pantalla completa ───────────── */

export function Lightbox({
  photos,
  index,
  setIndex,
  onClose,
  allowDownload,
  allowShare,
  eventName,
  extra,
  lupa = 'no',
  slug,
  onStale,
}: {
  photos: ClientPhoto[];
  index: number;
  setIndex: (i: number) => void;
  onClose: () => void;
  allowDownload: boolean;
  allowShare: boolean;
  eventName: string;
  /** Botones extra en la barra de abajo (lo usa el panel del cliente) */
  extra?: (p: ClientPhoto) => React.ReactNode;
  /** Lupa para revisar la nitidez (galerías en venta): 'nitida' sin marca de agua, 'aumento' agranda, 'no' */
  lupa?: TipoLupa;
  /** La imagen no carga (se reemplazó por su versión retocada): pedir la actual */
  onStale?: (id: string) => void;
  /** Evento (para pedir los pedacitos de la lupa nítida) */
  slug?: string;
}) {
  const p = photos[index];
  // Imagen HD que ya terminó de cargar (así no se pisa al cambiar rápido de foto ni al reemplazarla)
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loaded = !!p && loadedId === p.web;
  const [toast, setToast] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);

  // ───── Lupa con aumento: un círculo que agranda la zona bajo el mouse (solo con mouse, no en celular) ─────
  const lente = useRef<HTMLDivElement>(null);
  const fullImg = useRef<HTMLImageElement | null>(null);
  const [conMouse, setConMouse] = useState(false);
  const [pista, setPista] = useState(true);
  useEffect(() => {
    if (lupa !== 'aumento') return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    setConMouse(mq.matches);
  }, [lupa]);
  const lupaActiva = lupa === 'aumento' && conMouse;
  // Lupa nítida (como Retrato Escolar): la zona sin marca de agua, sin agrandar; también con el dedo
  const nitida = useRef<LupaMontada | null>(null);

  const go = useCallback(
    (d: number) => {
      const n = index + d;
      if (n >= 0 && n < photos.length) setIndex(n);
    },
    [index, photos.length, setIndex]
  );

  // Botón "atrás" del celular cierra el visor en vez de salir de la galería
  useEffect(() => {
    history.pushState({ visor: true }, '');
    const onPop = () => onClose();
    window.addEventListener('popstate', onPop);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const close = () => history.back();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') history.back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  // Precarga la anterior y la siguiente
  useEffect(() => {
    [photos[index + 1], photos[index - 1], photos[index + 2]].forEach((n) => {
      if (n) new Image().src = n.web;
    });
  }, [index, photos]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const setX = (x: number, y = 0, anim = false) => {
    const el = track.current;
    if (!el) return;
    el.style.transition = anim ? 'transform .3s cubic-bezier(0.23, 1, 0.32, 1)' : 'none';
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };

  // ───── Zoom: pellizcar con dos dedos, doble toque / doble clic, rueda del mouse ─────
  const stage = useRef<HTMLDivElement>(null);
  const zoomEl = useRef<HTMLDivElement>(null);
  const z = useRef({ s: 1, x: 0, y: 0 });
  const pinch = useRef<{ d: number; s: number; x: number; y: number; cx: number; cy: number } | null>(null);
  const pan = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const clampZ = () => {
    const r = stage.current?.getBoundingClientRect();
    const { s } = z.current;
    if (!r) return;
    const mx = ((s - 1) * r.width) / 2;
    const my = ((s - 1) * r.height) / 2;
    z.current.x = Math.max(-mx, Math.min(mx, z.current.x));
    z.current.y = Math.max(-my, Math.min(my, z.current.y));
  };
  const applyZ = (anim = false) => {
    const el = zoomEl.current;
    if (!el) return;
    clampZ();
    const { s, x, y } = z.current;
    el.style.transition = anim ? 'transform .3s cubic-bezier(0.23, 1, 0.32, 1)' : 'none';
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${s})`;
    setZoomed(s > 1.02);
  };
  /** Punto de pantalla → coordenadas relativas al centro del visor */
  const rel = (cx: number, cy: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { px: cx - r.left - r.width / 2, py: cy - r.top - r.height / 2 };
  };
  /** Cambia la escala manteniendo fijo el punto (px, py) */
  const zoomAt = (s: number, px: number, py: number, base = z.current) => {
    const ns = Math.max(1, Math.min(5, s));
    z.current = { s: ns, x: px - (px - base.x) * (ns / base.s), y: py - (py - base.y) * (ns / base.s) };
    if (ns === 1) z.current = { s: 1, x: 0, y: 0 };
  };
  const toggleZoom = (cx?: number, cy?: number) => {
    if (z.current.s > 1.02) {
      z.current = { s: 1, x: 0, y: 0 };
    } else {
      const { px, py } = cx === undefined ? { px: 0, py: 0 } : rel(cx, cy!);
      zoomAt(2.5, px, py);
    }
    applyZ(true);
  };

  const LADO_LUPA = 240;
  /** 01/11: era de 2× a 3,5× y Pablo lo sintió demasiado; ahora agranda 1,5× fijo. */
  const AUMENTO_LUPA = 1.5;
  /**
   * Ubica la lupa bajo el mouse y muestra esa zona agrandada (1,5×).
   * Mide la foto en pantalla (con el zoom aplicado), así sigue andando con la foto ampliada.
   */
  const moverLupa = (cx: number, cy: number) => {
    const el = lente.current;
    const r = stage.current?.getBoundingClientRect();
    const ri = fullImg.current?.getBoundingClientRect();
    if (!el || !r || !ri?.width) return;
    // Rectángulo que ocupa la foto dentro de su caja (object-fit: contain)
    const esc = Math.min(ri.width / p.w, ri.height / p.h);
    const w = p.w * esc;
    const h = p.h * esc;
    const x0 = ri.left - r.left + (ri.width - w) / 2;
    const y0 = ri.top - r.top + (ri.height - h) / 2;
    const mx = cx - r.left;
    const my = cy - r.top;
    if (mx < x0 || mx > x0 + w || my < y0 || my > y0 + h) return ocultarLupa();
    const f = AUMENTO_LUPA;
    el.style.display = 'block';
    el.style.transform = `translate3d(${mx - LADO_LUPA / 2}px, ${my - LADO_LUPA / 2}px, 0)`;
    el.style.backgroundImage = `url("${p.web}")`;
    el.style.backgroundSize = `${w * f}px ${h * f}px`;
    el.style.backgroundPosition = `${-((mx - x0) * f - LADO_LUPA / 2)}px ${-((my - y0) * f - LADO_LUPA / 2)}px`;
    if (pista) setPista(false);
  };
  const ocultarLupa = () => {
    if (lente.current) lente.current.style.display = 'none';
  };

  // Al cambiar de foto vuelve a tamaño normal
  useEffect(() => {
    z.current = { s: 1, x: 0, y: 0 };
    applyZ();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Lupa nítida: se monta sobre la foto que se está mirando y se saca al cambiar de foto
  useEffect(() => {
    const st = stage.current;
    const img = fullImg.current;
    if (lupa !== 'nitida' || !slug || !st || !img) return;
    const id = p.id;
    const l = montarLupa(st, img, {
      urlRecorte: (cx, cy, s) => `/api/e/${encodeURIComponent(slug)}/lupa/${id}?cx=${cx}&cy=${cy}&s=${s}`,
    });
    nitida.current = l;
    return () => {
      l.destruir();
      if (nitida.current === l) nitida.current = null;
    };
  }, [lupa, slug, p.id]);
  // 21/11: apenas se abre una foto se le pide al servidor un pedacito chiquito de ella y de la siguiente,
  // así arma su copia para la lupa mientras el invitado mira (la primera vez tardaba unos 5 segundos)
  useEffect(() => {
    if (lupa !== 'nitida' || !slug) return;
    const ids = [photos[index]?.id, photos[index + 1]?.id, photos[index - 1]?.id].filter((x): x is string => !!x);
    const t = setTimeout(() => {
      for (const id of ids)
        fetch(`/api/e/${encodeURIComponent(slug)}/lupa/${id}?cx=0.5&cy=0.5&s=0.05`, { credentials: 'same-origin' }).catch(() => {});
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lupa, slug, p.id]);
  /** true mientras se usa la lupa con el dedo: ese toque no cuenta como deslizar */
  const conLupaTactil = () => !!nitida.current?.usadaRecien();

  const dist = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      touch.current = null;
      pan.current = null;
      setX(0);
      const { px, py } = rel(
        (e.touches[0].clientX + e.touches[1].clientX) / 2,
        (e.touches[0].clientY + e.touches[1].clientY) / 2
      );
      pinch.current = { d: dist(e.touches), s: z.current.s, x: z.current.x, y: z.current.y, cx: px, cy: py };
      return;
    }
    if (e.touches.length !== 1) return;
    const t0 = e.touches[0];
    if (z.current.s > 1.02) {
      pan.current = { px: t0.clientX, py: t0.clientY, x: z.current.x, y: z.current.y };
    }
    touch.current = { x: t0.clientX, y: t0.clientY, t: Date.now() };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (conLupaTactil() && !pinch.current) {
      touch.current = null;
      pan.current = null;
      setX(0);
      return;
    }
    if (pinch.current && e.touches.length === 2) {
      const b = pinch.current;
      const { px, py } = rel(
        (e.touches[0].clientX + e.touches[1].clientX) / 2,
        (e.touches[0].clientY + e.touches[1].clientY) / 2
      );
      zoomAt(b.s * (dist(e.touches) / b.d), b.cx, b.cy, { s: b.s, x: b.x, y: b.y });
      z.current.x += px - b.cx;
      z.current.y += py - b.cy;
      applyZ();
      return;
    }
    if (pan.current) {
      z.current.x = pan.current.x + (e.touches[0].clientX - pan.current.px);
      z.current.y = pan.current.y + (e.touches[0].clientY - pan.current.py);
      applyZ();
      return;
    }
    if (!touch.current) return;
    const dx = e.touches[0].clientX - touch.current.x;
    const dy = e.touches[0].clientY - touch.current.y;
    if (Math.abs(dx) > Math.abs(dy)) setX(dx);
    else if (dy > 0) setX(0, dy);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (pinch.current) {
      if (e.touches.length < 2) {
        pinch.current = null;
        if (z.current.s < 1.05) z.current = { s: 1, x: 0, y: 0 };
        applyZ(true);
      }
      return;
    }
    if (conLupaTactil()) {
      touch.current = null;
      pan.current = null;
      setX(0, 0, true);
      return;
    }
    const tEnd = e.changedTouches[0];
    const start = touch.current;
    touch.current = null;
    const wasPan = pan.current;
    pan.current = null;

    // Doble toque: ampliar / volver
    if (start && Date.now() - start.t < 250 && Math.hypot(tEnd.clientX - start.x, tEnd.clientY - start.y) < 12) {
      const prev = lastTap.current;
      if (prev && Date.now() - prev.t < 320 && Math.hypot(tEnd.clientX - prev.x, tEnd.clientY - prev.y) < 40) {
        lastTap.current = null;
        setX(0);
        toggleZoom(tEnd.clientX, tEnd.clientY);
        return;
      }
      lastTap.current = { t: Date.now(), x: tEnd.clientX, y: tEnd.clientY };
    }
    if (wasPan || !start) return;

    const dx = tEnd.clientX - start.x;
    const dy = tEnd.clientY - start.y;
    const fast = Date.now() - start.t < 250;
    if (Math.abs(dx) > Math.abs(dy) && (Math.abs(dx) > 70 || (fast && Math.abs(dx) > 30))) {
      const d = dx < 0 ? 1 : -1;
      if (index + d >= 0 && index + d < photos.length) {
        setX(0);
        go(d);
        return;
      }
    } else if (dy > 110 || (fast && dy > 50)) {
      close();
      return;
    }
    setX(0, 0, true);
  };

  // Mouse: doble clic amplía, arrastrar mueve, rueda acerca/aleja
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const onMouseDown = (e: React.MouseEvent) => {
    if (z.current.s <= 1.02) return;
    e.preventDefault();
    drag.current = { px: e.clientX, py: e.clientY, x: z.current.x, y: z.current.y };
  };
  const onMouseMove = (e: React.MouseEvent) => {
    if (!drag.current) return;
    z.current.x = drag.current.x + (e.clientX - drag.current.px);
    z.current.y = drag.current.y + (e.clientY - drag.current.py);
    applyZ();
  };
  const onMouseUp = () => {
    drag.current = null;
  };
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { px, py } = rel(e.clientX, e.clientY);
      zoomAt(z.current.s * Math.exp(-e.deltaY * 0.0022), px, py);
      applyZ();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fileName = `${eventName.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'foto'}-${p.name}.jpg`;

  const share = async () => {
    setSharing(true);
    try {
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share) {
        try {
          const blob = await (await fetch(p.web)).blob();
          const file = new File([blob], fileName, { type: 'image/jpeg' });
          if (nav.canShare?.({ files: [file] })) {
            await nav.share({ files: [file], title: eventName });
            return;
          }
        } catch (err) {
          if ((err as Error).name === 'AbortError') return;
        }
        await nav.share({ title: eventName, url: location.href });
        return;
      }
      await navigator.clipboard.writeText(location.href);
      setToast('Link copiado');
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setToast('No se pudo compartir');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="lb" role="dialog" aria-modal="true" aria-label="Foto">
      <div className="lb-top">
        <span className="lb-count">
          {index + 1} / {photos.length}
        </span>
        <div className="row" style={{ gap: 4 }}>
          <button className="lb-x" onClick={() => toggleZoom()} aria-label={zoomed ? 'Achicar' : 'Ampliar'}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="11" cy="11" r="6.5" />
              <path d={zoomed ? 'M8 11h6M16 16l4 4' : 'M8 11h6M11 8v6M16 16l4 4'} />
            </svg>
          </button>
          <button className="lb-x" onClick={close} aria-label="Cerrar">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        </div>
      </div>

      <div
        className={`lb-stage${zoomed ? ' zoomed' : ''}${lupaActiva && !zoomed ? ' con-lupa' : ''}${lupa === 'nitida' ? ' con-nitida' : ''}`}
        ref={stage}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onDoubleClick={(e) => toggleZoom(e.clientX, e.clientY)}
        onMouseDown={onMouseDown}
        onMouseMove={(e) => {
          onMouseMove(e);
          if (lupaActiva) moverLupa(e.clientX, e.clientY);
        }}
        onMouseUp={onMouseUp}
        onMouseLeave={() => {
          onMouseUp();
          ocultarLupa();
        }}
      >
        <div className="lb-track" ref={track}>
          <div className="lb-zoom" ref={zoomEl}>
          <img key={`t-${p.thumb}`} className="lb-img lb-thumb" src={p.thumb} alt="" draggable={false} />
          <img
            key={`w-${p.web}`}
            className={`lb-img lb-full${loaded ? ' ok' : ''}`}
            src={p.web}
            alt=""
            draggable={false}
            fetchPriority="high"
            decoding="async"
            ref={(el) => {
              fullImg.current = el;
              // si ya estaba en caché, el evento load puede haber pasado antes
              if (el?.complete && el.naturalWidth) setLoadedId(p.web);
            }}
            onLoad={() => setLoadedId(p.web)}
            onError={() => onStale?.(p.id)}
          />
          </div>
        </div>
        {!loaded && <span className="lb-loading" aria-label="Cargando en HD" />}
        {lupaActiva && (
          <>
            <div className="lb-lupa" key={p.id} ref={lente} aria-hidden />
            <span className={`lb-lupa-pista${pista ? '' : ' fuera'}`} aria-hidden>
              Pasá el mouse por la foto para verla en detalle
            </span>
          </>
        )}
        {!zoomed && index > 0 && (
          <button className="lb-nav lb-prev" onClick={() => go(-1)} aria-label="Anterior">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        {!zoomed && index < photos.length - 1 && (
          <button className="lb-nav lb-next" onClick={() => go(1)} aria-label="Siguiente">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}
      </div>

      {(allowDownload || allowShare || extra) && (
        <div className="lb-bot">
          <div className="row" style={{ justifyContent: 'center' }}>
            {extra?.(p)}
            {allowDownload && (
              <a className="lb-btn main" href={`${p.web}?download=${encodeURIComponent(fileName)}`} download={fileName}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" />
                </svg>
                Descargar
              </a>
            )}
            {allowShare && (
              <button className="lb-btn" onClick={share} disabled={sharing}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M5 13v6h14v-6" />
                </svg>
                {sharing ? 'Preparando…' : 'Compartir'}
              </button>
            )}
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
