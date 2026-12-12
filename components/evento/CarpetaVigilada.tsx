'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { EstadoFoto, MensajeWorker } from '@/lib/vigilar.worker';

type DirHandle = {
  name: string;
  kind: 'directory';
  queryPermission(o: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'read' }): Promise<PermissionState>;
};
type Fila = { nombre: string; estado: EstadoFoto; msg?: string };
type Estado = 'sin-soporte' | 'quieto' | 'conectando' | 'vigilando' | 'error';

// ───────── carpeta recordada por evento (IndexedDB guarda el acceso, no las fotos) ─────────
const DB = 'galeria-carpetas';
function abrir() {
  return new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('carpetas');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function guardada(slug: string): Promise<DirHandle | null> {
  try {
    const db = await abrir();
    return await new Promise((res) => {
      const r = db.transaction('carpetas').objectStore('carpetas').get(slug);
      r.onsuccess = () => res((r.result as DirHandle) ?? null);
      r.onerror = () => res(null);
    });
  } catch {
    return null;
  }
}
async function recordar(slug: string, dir: DirHandle) {
  try {
    const db = await abrir();
    db.transaction('carpetas', 'readwrite').objectStore('carpetas').put(dir, slug);
  } catch {
    // sin IndexedDB (modo incógnito estricto): la próxima vez se elige de nuevo
  }
}
async function olvidarGuardada(slug: string) {
  try {
    const db = await abrir();
    db.transaction('carpetas', 'readwrite').objectStore('carpetas').delete(slug);
  } catch {}
}

/**
 * Subida automática: el fotógrafo elige la carpeta donde exporta (Lightroom, Capture One)
 * y cada foto nueva sube sola mientras la pestaña esté abierta. Solo Chrome y Edge.
 */
export default function CarpetaVigilada({ slug }: { slug: string }) {
  const router = useRouter();
  const worker = useRef<Worker | null>(null);
  const [estado, setEstado] = useState<Estado>('quieto');
  const [msg, setMsg] = useState('');
  const [dir, setDir] = useState<DirHandle | null>(null);
  const [anterior, setAnterior] = useState<DirHandle | null>(null);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [enCola, setEnCola] = useState(0);
  const subidas = useRef(0);
  const refrescar = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!('showDirectoryPicker' in window) || typeof OffscreenCanvas === 'undefined') {
      setEstado('sin-soporte');
      return;
    }
    guardada(slug).then(setAnterior);
    nuevoWorker();
    return () => {
      worker.current?.terminate();
      clearTimeout(refrescar.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  /** El worker lee la carpeta. Al detener se cierra entero: así el navegador suelta la carpeta y Windows deja moverla o borrarla. */
  function nuevoWorker() {
    worker.current?.terminate();
    const w = new Worker(new URL('../../lib/vigilar.worker.ts', import.meta.url));
    worker.current = w;
    w.onmessage = (e: MessageEvent<MensajeWorker>) => {
      const m = e.data;
      if (m.tipo === 'estado') {
        setEstado(m.estado === 'detenido' ? 'quieto' : m.estado);
        setMsg(m.msg ?? '');
        setEnCola(m.enCola ?? 0);
        return;
      }
      setFilas((prev) => [{ nombre: m.nombre, estado: m.estado, msg: m.msg }, ...prev.filter((f) => f.nombre !== m.nombre)].slice(0, 60));
      if (m.estado === 'ok' || m.estado === 'pendiente') {
        subidas.current++;
        // La grilla y el contador del panel se actualizan de a tandas, no por cada foto
        clearTimeout(refrescar.current);
        refrescar.current = setTimeout(() => router.refresh(), 4000);
      }
    };
  }

  // Aviso al cerrar la pestaña mientras vigila
  useEffect(() => {
    if (estado !== 'vigilando' && estado !== 'conectando') return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', avisar);
    // Que la notebook no se suspenda mientras sube (si el navegador lo permite)
    let lock: { release(): Promise<void> } | null = null;
    (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => {});
    return () => {
      window.removeEventListener('beforeunload', avisar);
      lock?.release().catch(() => {});
    };
  }, [estado]);

  // Mientras sube, cualquier enlace de la web se abre en una pestaña nueva: si esta página se cambiara, la subida se cortaría
  useEffect(() => {
    if (estado !== 'vigilando' && estado !== 'conectando') return;
    const alClic = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // anclas de la misma página
      if (url.pathname.startsWith('/api/')) return; // descargas (ZIP, QR): no cambian de página
      e.preventDefault();
      e.stopPropagation(); // que el enlace de Next no navegue en esta pestaña
      window.open(url.href, '_blank', 'noopener');
    };
    document.addEventListener('click', alClic, true);
    return () => document.removeEventListener('click', alClic, true);
  }, [estado]);

  const empezar = useCallback(
    (d: DirHandle) => {
      setDir(d);
      setFilas([]);
      subidas.current = 0;
      recordar(slug, d);
      setAnterior(d);
      setMsg('');
      worker.current?.postMessage({ tipo: 'empezar', dir: d, slug });
    },
    [slug]
  );

  const elegir = async () => {
    try {
      const d = await (window as unknown as { showDirectoryPicker(o: { mode: 'read'; id: string }): Promise<DirHandle> }).showDirectoryPicker({
        mode: 'read',
        id: 'galeria-fotos',
      });
      empezar(d);
    } catch {
      // canceló el selector
    }
  };

  const retomar = async () => {
    if (!anterior) return;
    try {
      const ok =
        (await anterior.queryPermission({ mode: 'read' })) === 'granted' ||
        (await anterior.requestPermission({ mode: 'read' })) === 'granted';
      if (ok) empezar(anterior);
      else setMsg('Sin permiso para leer esa carpeta. Elegila de nuevo.');
    } catch {
      setAnterior(null);
      setMsg('Esa carpeta ya no está disponible. Elegí una.');
    }
  };

  const parar = () => {
    nuevoWorker();
    setDir(null);
    setEstado('quieto');
    setEnCola(0);
    router.refresh();
  };

  const olvidar = () => {
    olvidarGuardada(slug);
    setAnterior(null);
    setMsg('');
  };

  if (estado === 'sin-soporte')
    return (
      <p className="cv-nota">
        La subida automática funciona en <b>Chrome</b> o <b>Edge</b> en una computadora. Desde acá podés subir arrastrando las fotos.
      </p>
    );

  const activo = estado === 'vigilando' || estado === 'conectando';
  const rep = filas.filter((f) => f.estado === 'repetida').length;
  const err = filas.filter((f) => f.estado === 'error').length;

  return (
    <div className="cv">
      {!activo ? (
        <>
          <p className="cv-txt">
            Elegí la carpeta donde exportás las fotos. Mientras esta pestaña esté abierta, cada foto nueva sube sola, achicada
            y sin repetir números de cámara. Si volvés a exportar una foto retocada con el mismo nombre, queda en espera
            arriba de todo para que elijas si reemplaza la original o se suma como nueva. Podés seguir trabajando en Lightroom.
          </p>
          <div className="row">
            {anterior && (
              <button className="btn" onClick={retomar}>
                Retomar «{anterior.name}»
              </button>
            )}
            <button className={`btn${anterior ? ' ghost' : ''}`} onClick={elegir}>
              {anterior ? 'Elegir otra carpeta' : 'Elegir carpeta'}
            </button>
            {anterior && (
              <button className="cv-olvidar" onClick={olvidar}>
                Olvidar «{anterior.name}»
              </button>
            )}
          </div>
          {(msg || estado === 'error') && (
            <p className="err" role="alert">
              {msg || 'Algo falló. Probá de nuevo.'}
            </p>
          )}
          {filas.length > 0 && (
            <p className="cv-nota">
              Última vez: {subidas.current} {subidas.current === 1 ? 'subida' : 'subidas'}
              {rep ? ` · ${rep} ya estaban` : ''}
              {err ? ` · ${err} con error` : ''}.
            </p>
          )}
        </>
      ) : (
        <>
          <div className="cv-vivo" role="status">
            <span className="cv-punto" aria-hidden />
            <div>
              <b>{estado === 'conectando' ? 'Conectando…' : `Vigilando «${dir?.name}»`}</b>
              <span>
                {subidas.current} {subidas.current === 1 ? 'subida' : 'subidas'} en esta sesión
                {enCola ? ` · ${enCola} en proceso` : ''}
                {err ? ` · ${err} con error` : ''}
              </span>
            </div>
            <button className="btn ghost" onClick={parar}>
              Detener
            </button>
          </div>
          <p className="cv-nota">Dejá esta pestaña abierta: mientras sube, lo que toques del menú se abre en otra pestaña. Si la cerrás, se deja de subir; al volver, tocá «Retomar». Para mover o borrar la carpeta, primero tocá Detener.</p>
        </>
      )}

      {filas.length > 0 && (
        <div className="up-list" aria-live="polite">
          {filas.slice(0, 12).map((f) => (
            <div key={f.nombre} className={`up-row ${f.estado}`}>
              <span>{f.nombre}</span>
              <span>
                {f.estado === 'ok' && '✓ subida'}
                {f.estado === 'subiendo' && (f.msg ? `${f.msg}…` : 'subiendo…')}
                {f.estado === 'repetida' && 'ya estaba'}
                {f.estado === 'pendiente' && 'retocada: decidí en el panel'}
                {f.estado === 'error' && (f.msg || 'error')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
