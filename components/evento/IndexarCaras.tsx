'use client';

import { useEffect, useRef, useState } from 'react';

type Estado = { total: number; listas: number; pendientes: { id: string; url: string }[] };

/** Cada cuánto se fija si entraron fotos nuevas para analizar, cuando ya no queda ninguna. */
const ESPERA_MS = 20_000;

/**
 * Búsqueda por selfie: mientras el panel del evento está abierto, analiza en esta compu las caras de las fotos
 * que van entrando (también las que sube el script de la notebook) y guarda solo sus huellas.
 */
export default function IndexarCaras({ eventId }: { eventId: string }) {
  const [estado, setEstado] = useState<{ total: number; listas: number } | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [pausa, setPausa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pausaRef = useRef(pausa);
  pausaRef.current = pausa;

  useEffect(() => {
    let vivo = true;
    let espera: ReturnType<typeof setTimeout>;

    const ciclo = async () => {
      if (!vivo) return;
      try {
        const r = await fetch(`/api/panel/caras/${eventId}`, { cache: 'no-store' });
        if (!r.ok) throw new Error('No se pudo consultar');
        const d = (await r.json()) as Estado;
        if (!vivo) return;
        setEstado({ total: d.total, listas: d.listas });
        if (d.pendientes.length && !pausaRef.current) {
          setTrabajando(true);
          const { huellasDeUrl } = await import('@/lib/carasNavegador');
          const fotos: { id: string; caras: number[][] }[] = [];
          for (const p of d.pendientes) {
            if (!vivo || pausaRef.current) break;
            // Si una foto no carga, se marca sin caras para no trabarse en ella
            const caras = await huellasDeUrl(p.url).catch(() => []);
            fotos.push({ id: p.id, caras });
          }
          if (fotos.length) {
            const g = await fetch(`/api/panel/caras/${eventId}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fotos }),
            });
            if (!g.ok) throw new Error('No se pudieron guardar las caras');
            setError(null);
          }
          espera = setTimeout(ciclo, 300);
          return;
        }
        setTrabajando(false);
      } catch (e) {
        setTrabajando(false);
        setError(e instanceof Error ? e.message : 'Error');
      }
      espera = setTimeout(ciclo, ESPERA_MS);
    };

    ciclo();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [eventId]);

  const faltan = estado ? estado.total - estado.listas : 0;
  const pct = estado && estado.total ? Math.round((estado.listas / estado.total) * 100) : 0;

  return (
    <section className="pn-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>Búsqueda por selfie</h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0 }}>
        Los invitados se sacan una selfie y ven solo las fotos donde aparecen. Mientras esta página esté abierta, esta compu analiza
        las caras de cada foto que entra. La selfie se procesa en el celular del invitado y nunca se sube.
      </p>
      {estado && estado.total > 0 && (
        <>
          <div style={{ height: 6, borderRadius: 99, background: 'var(--line)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent-borde, #6fca8c)', transition: 'width .4s' }} />
          </div>
          <p style={{ fontSize: 14, margin: 0 }}>
            {estado.listas} de {estado.total} fotos analizadas
            {faltan > 0 ? (pausa ? ' · en pausa' : trabajando ? ' · analizando…' : '') : ' · ¡listo!'}
          </p>
        </>
      )}
      {estado && estado.total === 0 && <p style={{ fontSize: 14, margin: 0 }}>Cuando subas fotos se van a analizar solas.</p>}
      {error && <p style={{ fontSize: 13, color: 'var(--bad)', margin: 0 }}>{error}. Se vuelve a intentar solo.</p>}
      {faltan > 0 && (
        <div className="row">
          <button type="button" className="btn ghost" onClick={() => setPausa((p) => !p)}>
            {pausa ? 'Seguir analizando' : 'Pausar'}
          </button>
        </div>
      )}
    </section>
  );
}
