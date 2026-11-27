'use client';

import { useCallback, useState } from 'react';
import type { ClientPhoto } from '@/lib/server';

/** Máximo de fotos por envío (más que esto WhatsApp y los celulares se traban) */
export const MAX_COMPARTIR = 30;

/** Selección de varias fotos para mandarlas a alguien (todas las galerías). */
export function useSeleccion() {
  const [modo, setModo] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);

  const alternar = useCallback((id: string) => {
    setSel((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARTIR) {
        setAviso(`Podés mandar hasta ${MAX_COMPARTIR} fotos por vez`);
        return prev;
      }
      return [...prev, id];
    });
  }, []);
  const entrar = useCallback(() => setModo(true), []);
  const salir = useCallback(() => {
    setModo(false);
    setSel([]);
  }, []);
  /** Saca de la selección las fotos que el fotógrafo borró */
  const quitarNoDisponibles = useCallback((existe: (id: string) => boolean) => {
    setSel((prev) => (prev.every(existe) ? prev : prev.filter(existe)));
  }, []);

  return { modo, sel, set: new Set(sel), alternar, entrar, salir, quitarNoDisponibles, aviso, setAviso };
}
export type Seleccion = ReturnType<typeof useSeleccion>;

/** Botón de la cabecera: «Seleccionar» / «Cancelar». */
export function BotonSeleccionar({ seleccion }: { seleccion: Seleccion }) {
  return (
    <button
      className={`gs-boton${seleccion.modo ? ' on' : ''}`}
      onClick={seleccion.modo ? seleccion.salir : seleccion.entrar}
      aria-pressed={seleccion.modo}
    >
      {seleccion.modo ? (
        'Cancelar'
      ) : (
        <>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="4" y="4" width="16" height="16" rx="4" />
            <path d="M8.5 12.2l2.5 2.5 4.5-5" />
          </svg>
          Seleccionar y compartir
        </>
      )}
    </button>
  );
}

/** Tilde arriba de cada foto mientras se está seleccionando. */
export function CheckTile({ elegida, numero }: { elegida: boolean; numero: number }) {
  return (
    <span className={`gs-check${elegida ? ' on' : ''}`} aria-hidden>
      {elegida ? numero : ''}
    </span>
  );
}

function nombreArchivo(evento: string, p: ClientPhoto) {
  const base = evento.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'foto';
  return `${base}-${p.name}.jpg`;
}

/** Link a la galería que muestra solo estas fotos */
export function linkDeFotos(slug: string, ids: string[]) {
  return `${location.origin}/e/${encodeURIComponent(slug)}?fotos=${ids.join(',')}`;
}

/**
 * Comparte las fotos elegidas. Si el evento permite descargar o compartir, manda los
 * archivos (en el celular se abre WhatsApp, Instagram, mail… con las fotos adjuntas).
 * Si no se puede adjuntar (compu, evento «solo ver» o en venta), manda un link con esas fotos.
 * Devuelve el mensaje para mostrar, o null si se compartió (o el invitado canceló).
 */
export async function compartirFotos(opts: {
  fotos: ClientPhoto[];
  slug: string;
  evento: string;
  archivos: boolean;
  progreso?: (hechas: number) => void;
}): Promise<{ ok: boolean; msg: string | null }> {
  const { fotos, slug, evento, archivos, progreso } = opts;
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const url = linkDeFotos(slug, fotos.map((p) => p.id));
  const titulo = fotos.length === 1 ? `Una foto de ${evento}` : `${fotos.length} fotos de ${evento}`;

  try {
    if (archivos && nav.share && nav.canShare) {
      // ¿El celular acepta archivos? (se prueba con uno vacío antes de bajar todo)
      const prueba = new File([new Blob()], 'x.jpg', { type: 'image/jpeg' });
      if (nav.canShare({ files: [prueba] })) {
        const files: File[] = [];
        let hechas = 0;
        // De a 4 en paralelo: rápido sin saturar la señal del salón
        for (let i = 0; i < fotos.length; i += 4) {
          const tanda = await Promise.all(
            fotos.slice(i, i + 4).map(async (p) => {
              const blob = await (await fetch(p.web)).blob();
              progreso?.(++hechas);
              return new File([blob], nombreArchivo(evento, p), { type: blob.type || 'image/jpeg' });
            })
          );
          files.push(...tanda);
        }
        if (nav.canShare({ files })) {
          await nav.share({ files, title: titulo });
          return { ok: true, msg: null };
        }
      }
    }
    if (nav.share) {
      await nav.share({ title: titulo, text: titulo, url });
      return { ok: true, msg: null };
    }
    await navigator.clipboard.writeText(url);
    return { ok: true, msg: 'Link copiado: pegalo en WhatsApp o donde quieras' };
  } catch (err) {
    if ((err as Error).name === 'AbortError') return { ok: false, msg: null };
    // Si falló adjuntar, se intenta con el link
    try {
      await navigator.clipboard.writeText(url);
      return { ok: true, msg: 'Link copiado: pegalo en WhatsApp o donde quieras' };
    } catch {
      return { ok: false, msg: 'No se pudo compartir. Probá de nuevo.' };
    }
  }
}

/** Barra fija abajo mientras se seleccionan fotos. */
export function BarraCompartir({
  seleccion,
  fotos,
  slug,
  evento,
  archivos,
}: {
  seleccion: Seleccion;
  fotos: Map<string, ClientPhoto>;
  slug: string;
  evento: string;
  archivos: boolean;
}) {
  const [preparando, setPreparando] = useState<number | null>(null);
  const n = seleccion.sel.length;

  const compartir = async () => {
    const elegidas = seleccion.sel.map((id) => fotos.get(id)).filter((p): p is ClientPhoto => !!p);
    if (!elegidas.length) return;
    setPreparando(0);
    const r = await compartirFotos({ fotos: elegidas, slug, evento, archivos, progreso: setPreparando });
    setPreparando(null);
    if (r.msg) seleccion.setAviso(r.msg);
    if (r.ok) seleccion.salir();
  };

  return (
    <div className={`gs-barra${seleccion.modo ? ' show' : ''}`} aria-hidden={!seleccion.modo}>
      <div className="gs-barra-in">
        <span className="gs-barra-n">
          {n === 0 ? 'Tocá las fotos que querés mandar' : `${n} ${n === 1 ? 'foto elegida' : 'fotos elegidas'}`}
        </span>
        <button className="gs-barra-b" onClick={compartir} disabled={!n || preparando !== null} tabIndex={seleccion.modo ? 0 : -1}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden>
            <path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M5 13v6h14v-6" />
          </svg>
          {preparando !== null ? `Preparando ${preparando}/${n}` : 'Compartir'}
        </button>
      </div>
    </div>
  );
}
