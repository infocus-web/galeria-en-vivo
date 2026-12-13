'use client';

/**
 * 13/12/2026 (Pablo): editor de encuadre y blanco y negro de una copia impresa (traído de Retrato Escolar).
 * El invitado mueve y acerca la foto dentro de un marco con la proporción real del papel y puede girar el marco.
 * Devuelve el recuadro relativo a la foto (0-1). Pasar el zoom recomendado se permite, pero hay que aceptar
 * que la calidad de esa copia queda bajo su responsabilidad.
 */

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ZOOM_RECOMENDADO, ZOOM_TOPE, esNeutro, estiloVista, medidasPapel, type Encuadre } from '@/lib/encuadre';

type Estado = {
  iw: number;
  ih: number;
  horizontal: boolean;
  zoom: number;
  mf: { x: number; y: number; w: number; h: number };
  pos: { x: number; y: number };
};

/**
 * `cerrar()`: sin cambios · `cerrar(null)`: quitar el ajuste · `cerrar(encuadre)`: guardar.
 */
export function EditorEncuadre({
  src,
  tamano,
  inicial,
  cerrar,
}: {
  src: string;
  tamano: string;
  inicial: Encuadre | null;
  cerrar: (r?: Encuadre | null) => void;
}) {
  const medidas = medidasPapel(tamano) ?? [1, 1];
  const escenaRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const marcoRef = useRef<HTMLDivElement>(null);
  const g = useRef<Estado>({ iw: 0, ih: 0, horizontal: false, zoom: 1, mf: { x: 0, y: 0, w: 0, h: 0 }, pos: { x: 0, y: 0 } });
  const punteros = useRef(new Map<number, { x: number; y: number }>());
  const pellizco = useRef({ dist: 0, zoom: 1 });
  const [cargada, setCargada] = useState(false);
  const [error, setError] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [byn, setByn] = useState(!!inicial?.byn);
  const [acepta, setAcepta] = useState(!!inicial?.aceptaRiesgo);
  const excede = zoom > ZOOM_RECOMENDADO + 0.005;

  const proporcion = () => (g.current.horizontal ? medidas[1] / medidas[0] : medidas[0] / medidas[1]); // ancho / alto
  const escalaCubre = () => Math.max(g.current.mf.w / g.current.iw, g.current.mf.h / g.current.ih);
  const escala = () => escalaCubre() * g.current.zoom;

  function armarMarco() {
    const escena = escenaRef.current;
    const marco = marcoRef.current;
    if (!escena || !marco) return;
    const r = escena.getBoundingClientRect();
    const margen = Math.max(16, Math.min(r.width, r.height) * 0.06);
    const p = proporcion();
    let w = r.width - margen * 2;
    let h = w / p;
    if (h > r.height - margen * 2) {
      h = r.height - margen * 2;
      w = h * p;
    }
    g.current.mf = { x: (r.width - w) / 2, y: (r.height - h) / 2, w, h };
    Object.assign(marco.style, { left: `${g.current.mf.x}px`, top: `${g.current.mf.y}px`, width: `${w}px`, height: `${h}px` });
  }

  function pintar() {
    const s = g.current;
    const img = imgRef.current;
    if (!img || !s.iw) return;
    const k = escala();
    const dw = s.iw * k;
    const dh = s.ih * k;
    s.pos.x = Math.min(s.mf.x, Math.max(s.mf.x + s.mf.w - dw, s.pos.x));
    s.pos.y = Math.min(s.mf.y, Math.max(s.mf.y + s.mf.h - dh, s.pos.y));
    img.style.width = `${dw}px`;
    img.style.height = `${dh}px`;
    img.style.transform = `translate(${s.pos.x}px,${s.pos.y}px)`;
    setZoom(s.zoom);
  }

  function centrar() {
    const s = g.current;
    const k = escala();
    s.pos = { x: s.mf.x + (s.mf.w - s.iw * k) / 2, y: s.mf.y + (s.mf.h - s.ih * k) / 2 };
  }

  /** Cambia el zoom dejando quieto el punto (cx, cy) de la escena (por defecto, el centro del marco). */
  function fijarZoom(z: number, cx?: number, cy?: number) {
    const s = g.current;
    const px0 = cx ?? s.mf.x + s.mf.w / 2;
    const py0 = cy ?? s.mf.y + s.mf.h / 2;
    const k0 = escala();
    const px = (px0 - s.pos.x) / k0;
    const py = (py0 - s.pos.y) / k0;
    s.zoom = Math.max(1, Math.min(ZOOM_TOPE, z));
    const k1 = escala();
    s.pos = { x: px0 - px * k1, y: py0 - py * k1 };
    pintar();
  }

  /** Recuadro actual relativo a la foto (0-1). */
  function recuadro(): Encuadre {
    const s = g.current;
    const k = escala();
    const r = (n: number) => Math.round(n * 10000) / 10000;
    return { x: r((s.mf.x - s.pos.x) / (s.iw * k)), y: r((s.mf.y - s.pos.y) / (s.ih * k)), w: r(s.mf.w / (s.iw * k)), h: r(s.mf.h / (s.ih * k)) };
  }

  function aplicarRecuadro(e: Encuadre) {
    const s = g.current;
    s.horizontal = e.w * s.iw >= e.h * s.ih;
    armarMarco();
    s.zoom = Math.max(1, Math.min(ZOOM_TOPE, s.mf.w / (e.w * s.iw) / escalaCubre()));
    const k = escala();
    s.pos = { x: s.mf.x - e.x * s.iw * k, y: s.mf.y - e.y * s.ih * k };
    pintar();
  }

  function empezar(horizontal: boolean) {
    g.current.horizontal = horizontal;
    armarMarco();
    g.current.zoom = 1;
    centrar();
    pintar();
  }

  // Escape cierra solo el editor (no el carrito de atrás); la rueda del mouse acerca y aleja; al girar el celular se rearma.
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cerrar();
      }
    };
    const escena = escenaRef.current;
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      const r = escena!.getBoundingClientRect();
      fijarZoom(g.current.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), e.clientX - r.left, e.clientY - r.top);
    };
    const rearmar = () => g.current.iw && aplicarRecuadro(recuadro());
    document.addEventListener('keydown', tecla, true);
    escena?.addEventListener('wheel', rueda, { passive: false });
    window.addEventListener('resize', rearmar);
    return () => {
      document.removeEventListener('keydown', tecla, true);
      escena?.removeEventListener('wheel', rueda);
      window.removeEventListener('resize', rearmar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const alCargar = () => {
    const img = imgRef.current!;
    g.current.iw = img.naturalWidth;
    g.current.ih = img.naturalHeight;
    setCargada(true);
    if (inicial) aplicarRecuadro(inicial);
    else empezar(img.naturalWidth >= img.naturalHeight);
    escenaRef.current?.focus();
  };

  const abajo = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      pellizco.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: g.current.zoom };
    }
  };
  const mover = (e: PointerEvent<HTMLDivElement>) => {
    const antes = punteros.current.get(e.pointerId);
    if (!antes) return;
    const ahora = { x: e.clientX, y: e.clientY };
    punteros.current.set(e.pointerId, ahora);
    if (punteros.current.size === 1) {
      g.current.pos.x += ahora.x - antes.x;
      g.current.pos.y += ahora.y - antes.y;
      pintar();
    } else if (punteros.current.size === 2 && pellizco.current.dist > 0) {
      const [a, b] = [...punteros.current.values()];
      const r = e.currentTarget.getBoundingClientRect();
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      fijarZoom((pellizco.current.zoom * d) / pellizco.current.dist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    }
  };
  const soltar = (e: PointerEvent<HTMLDivElement>) => {
    punteros.current.delete(e.pointerId);
    if (punteros.current.size < 2) pellizco.current.dist = 0;
  };
  const teclas = (e: KeyboardEvent<HTMLDivElement>) => {
    const paso = 12;
    const p = g.current.pos;
    if (e.key === 'ArrowLeft') p.x += paso;
    else if (e.key === 'ArrowRight') p.x -= paso;
    else if (e.key === 'ArrowUp') p.y += paso;
    else if (e.key === 'ArrowDown') p.y -= paso;
    else if (e.key === '+' || e.key === '=') fijarZoom(g.current.zoom * 1.1);
    else if (e.key === '-') fijarZoom(g.current.zoom / 1.1);
    else return;
    e.preventDefault();
    pintar();
  };

  const guardar = () => {
    const e = recuadro();
    if (byn) e.byn = true;
    if (excede && acepta) e.aceptaRiesgo = true;
    cerrar(esNeutro(e) ? null : e);
  };

  // Va dentro de la capa del carrito (hereda el tema de la galería). Los clics no tienen que llegar al fondo del
  // carrito, que se cierra al tocarlo.
  return (
    <div className="enc" role="dialog" aria-modal="true" aria-label={`Ajustar la copia ${tamano}: encuadre y blanco y negro`} onClick={(e) => e.stopPropagation()}>
      <div className="enc-cab">
        <b>Ajustar copia · {tamano}</b>
        <button className="vc-cerrar" onClick={() => cerrar()} aria-label="Cerrar sin guardar">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <div
        className="enc-escena"
        ref={escenaRef}
        tabIndex={0}
        aria-label="Arrastrá la foto para moverla. Flechas: mover; + y −: acercar o alejar."
        onPointerDown={abajo}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onKeyDown={teclas}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          className={`enc-img${byn ? ' byn' : ''}`}
          src={src}
          alt=""
          draggable={false}
          onLoad={alCargar}
          onError={() => setError(true)}
          onContextMenu={(e) => e.preventDefault()}
        />
        <div className={`enc-marco${excede ? ' aviso' : ''}`} ref={marcoRef} />
      </div>

      <div className="enc-panel">
        {error ? (
          <p className="vc-error" role="alert">
            No se pudo cargar la foto. Cerrá y probá de nuevo.
          </p>
        ) : (
          <p className="enc-ayuda">Arrastrá la foto y usá el zoom. Lo que queda dentro del marco es lo que se imprime.</p>
        )}

        <div className="enc-color" role="group" aria-label="Color de la copia">
          <button type="button" aria-pressed={!byn} onClick={() => setByn(false)}>
            Color
          </button>
          <button type="button" aria-pressed={byn} onClick={() => setByn(true)}>
            Blanco y negro
          </button>
        </div>

        <label className="enc-zoom">
          <span>Zoom</span>
          <input
            type="range"
            min={1}
            max={ZOOM_TOPE}
            step={0.01}
            value={zoom}
            disabled={!cargada}
            onChange={(e) => fijarZoom(Number(e.target.value))}
          />
        </label>

        <p className={`enc-calidad${excede ? ' amarillo' : ''}`} role="status">
          <span className="enc-luz" aria-hidden />
          {excede ? 'Calidad de impresión: puede perder nitidez (más zoom del recomendado)' : 'Calidad de impresión: excelente'}
        </p>
        {excede && (
          <label className="enc-acepta">
            <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
            <span>Acepto que la calidad de esta copia queda bajo mi responsabilidad.</span>
          </label>
        )}

        <div className="enc-botones">
          <button type="button" className="enc-sec" disabled={!cargada} onClick={() => empezar(!g.current.horizontal)}>
            Girar marco
          </button>
          <button
            type="button"
            className="enc-sec"
            disabled={!cargada}
            onClick={() => {
              setByn(false);
              setAcepta(false);
              empezar(g.current.iw >= g.current.ih);
            }}
          >
            Restablecer
          </button>
          {inicial && (
            <button type="button" className="enc-sec" onClick={() => cerrar(null)}>
              Quitar ajuste
            </button>
          )}
          <button type="button" className="vc-pagar enc-listo" disabled={!cargada || (excede && !acepta)} onClick={guardar}>
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}

/** Miniatura de cómo queda impresa (solo la parte elegida, en blanco y negro si corresponde). */
export function VistaEncuadre({ src, e, w, h, alto = 56 }: { src: string; e: Encuadre; w: number; h: number; alto?: number }) {
  return (
    <span
      className="enc-vista"
      role="img"
      aria-label={`Vista previa del encuadre elegido${e.byn ? ', en blanco y negro' : ''}`}
      style={estiloVista(src, e, w, h, alto)}
    />
  );
}
