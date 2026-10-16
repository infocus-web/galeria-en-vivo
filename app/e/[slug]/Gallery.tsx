'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientPhoto } from '@/lib/server';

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
};

const PAGE = 60;
const POLL_MS = 15000;

function colsFor(w: number) {
  if (w < 640) return 2;
  if (w < 1024) return 3;
  if (w < 1500) return 4;
  return 5;
}

/** Ordena (más nuevas primero) y saca repetidas por id o por número de cámara. */
function merge(incoming: ClientPhoto[], prev: ClientPhoto[]) {
  const seen = new Set<string>();
  const out: ClientPhoto[] = [];
  for (const p of [...incoming, ...prev]) {
    const k = p.name || p.id;
    if (seen.has(p.id) || seen.has(k)) continue;
    seen.add(p.id);
    seen.add(k);
    out.push(p);
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/**
 * Masonry estable: se arma desde la foto más vieja a la más nueva, cada una en la
 * columna más corta, y después cada columna se muestra al revés. Así una foto nueva
 * aparece arriba de UNA columna y el resto de la grilla no se reacomoda.
 */
function layout(photos: ClientPhoto[], cols: number) {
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
  const [photos, setPhotos] = useState<ClientPhoto[]>(() => merge(props.initial, []));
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
    setPhotos((prev) => merge(items, prev));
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
      if (window.scrollY < 300 && open === null) applyNow(nuevas);
      else setPending((prev) => merge(nuevas, prev));
    },
    [applyNow, open]
  );
  const receiveRef = useRef(receive);
  receiveRef.current = receive;

  const remove = useCallback((id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
    setPending((prev) => prev.filter((p) => p.id !== id));
  }, []);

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
  }, [eventId, remove]);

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

  const rank = useMemo(() => {
    const m = new Map<string, number>();
    photos.forEach((p, i) => m.set(p.id, i));
    return m;
  }, [photos]);
  const columns = useMemo(() => layout(photos, cols), [photos, cols]);

  const total = photos.length + pending.length;
  const closeViewer = useCallback(() => setOpen(null), []);

  return (
    <main className="g-wrap" data-theme={theme}>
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
      </header>

      <button
        className={`g-pill${pending.length ? ' show' : ''}`}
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
                    onOpen={() => setOpen(rank.get(p.id) ?? 0)}
                  />
                ))}
            </div>
          ))}
        </section>
      )}
      <div ref={sentinel} className="g-sentinel" />
      {photos.length > 0 && <footer className="g-foot">{name}</footer>}

      {open !== null && photos[open] && (
        <Lightbox
          photos={photos}
          index={open}
          setIndex={setOpen}
          onClose={closeViewer}
          allowDownload={settings.allowDownload}
          allowShare={settings.allowShare}
          eventName={name}
        />
      )}
    </main>
  );
}

function Tile({ p, fresh, eager, onOpen }: { p: ClientPhoto; fresh: boolean; eager: boolean; onOpen: () => void }) {
  const [ok, setOk] = useState(false);
  return (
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
        ref={(el) => {
          if (el?.complete && el.naturalWidth) setOk(true);
        }}
      />
    </button>
  );
}

/* ───────────── Visor a pantalla completa ───────────── */

function Lightbox({
  photos,
  index,
  setIndex,
  onClose,
  allowDownload,
  allowShare,
  eventName,
}: {
  photos: ClientPhoto[];
  index: number;
  setIndex: (i: number) => void;
  onClose: () => void;
  allowDownload: boolean;
  allowShare: boolean;
  eventName: string;
}) {
  const p = photos[index];
  const [loaded, setLoaded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);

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
    setLoaded(false);
    [photos[index - 1], photos[index + 1]].forEach((n) => {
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

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!touch.current) return;
    const dx = e.touches[0].clientX - touch.current.x;
    const dy = e.touches[0].clientY - touch.current.y;
    if (Math.abs(dx) > Math.abs(dy)) setX(dx);
    else if (dy > 0) setX(0, dy);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    const fast = Date.now() - touch.current.t < 250;
    touch.current = null;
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
        <button className="lb-x" onClick={close} aria-label="Cerrar">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div className="lb-stage" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
        <div className="lb-track" ref={track}>
          <img key={`t-${p.id}`} className="lb-img lb-thumb" src={p.thumb} alt="" draggable={false} />
          <img
            key={`w-${p.id}`}
            className={`lb-img lb-full${loaded ? ' ok' : ''}`}
            src={p.web}
            alt=""
            draggable={false}
            onLoad={() => setLoaded(true)}
          />
        </div>
        {index > 0 && (
          <button className="lb-nav lb-prev" onClick={() => go(-1)} aria-label="Anterior">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        {index < photos.length - 1 && (
          <button className="lb-nav lb-next" onClick={() => go(1)} aria-label="Siguiente">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}
      </div>

      {(allowDownload || allowShare) && (
        <div className="lb-bot">
          <div className="row" style={{ justifyContent: 'center' }}>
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
