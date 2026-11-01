'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { guardarOrden, quitarOrdenManual } from '@/app/admin/actions';
import { compararCaptura, compararManual } from '@/lib/exif';
import type { FotoPanel } from './FotosPanel';

/** Las fotos en el mismo orden en que las ven los invitados en la galería. */
export function ordenGaleria(fotos: FotoPanel[], orden: 'asc' | 'desc' | 'manual') {
  const lista = fotos.map((f) => ({ ...f, at: f.at ?? '' }));
  if (orden === 'manual') return lista.sort(compararManual);
  if (orden === 'asc') return lista.sort(compararCaptura);
  return lista.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/**
 * Modo «Ordenar» de la grilla del evento: se arrastran las fotos al lugar que se quiere
 * (en el celular, con las flechas) y se guarda. La galería pasa a orden manual.
 */
export default function OrdenarFotos({
  eventId,
  fotos,
  orden,
  alTerminar,
}: {
  eventId: string;
  fotos: FotoPanel[];
  orden: 'asc' | 'desc' | 'manual';
  alTerminar: (aviso?: string) => void;
}) {
  // Arranca en el mismo orden en que hoy la ven los invitados
  const inicial = useMemo(() => ordenGaleria(fotos, orden), [fotos, orden]);

  const [lista, setLista] = useState(inicial);
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [cambios, setCambios] = useState(false);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const ultimo = useRef<string>('');

  const mover = (desde: number, hasta: number) => {
    if (desde === hasta || hasta < 0 || hasta >= lista.length) return;
    setLista((prev) => {
      const nueva = [...prev];
      const [f] = nueva.splice(desde, 1);
      nueva.splice(hasta, 0, f);
      return nueva;
    });
    setCambios(true);
  };

  const sobre = (e: React.DragEvent<HTMLDivElement>, destino: string) => {
    e.preventDefault();
    if (!arrastrando || arrastrando === destino) return;
    // Antes o después de la foto según de qué mitad viene el puntero
    const r = e.currentTarget.getBoundingClientRect();
    const despues = e.clientX > r.left + r.width / 2;
    const clave = `${destino}:${despues}`;
    if (ultimo.current === clave) return;
    ultimo.current = clave;
    const desde = lista.findIndex((f) => f.id === arrastrando);
    let hasta = lista.findIndex((f) => f.id === destino) + (despues ? 1 : 0);
    if (desde < hasta) hasta -= 1;
    mover(desde, hasta);
  };

  const guardar = () =>
    start(async () => {
      setError('');
      const r = await guardarOrden(eventId, lista.map((f) => f.id));
      if (r?.error) return setError(r.error);
      alTerminar('Orden guardado: la galería ya se ve así.');
    });

  const automatico = () =>
    start(async () => {
      await quitarOrdenManual(eventId, 'asc');
      alTerminar('Volvió al orden automático (por hora en que se sacó cada foto).');
    });

  return (
    <>
      <div className="fp-cab">
        <h2 style={{ margin: 0 }}>Ordenar fotos · {lista.length}</h2>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn ghost fp-chico" onClick={() => alTerminar()} disabled={pending}>
            Cancelar
          </button>
          <button className="btn fp-chico" onClick={guardar} disabled={pending || !cambios}>
            {pending ? 'Guardando…' : 'Guardar orden'}
          </button>
        </div>
      </div>
      <p className="of-ayuda">
        Arrastrá cada foto al lugar que quieras. En el celular, usá las flechas. Así la ven los invitados, de la primera a la última.
        {orden === 'manual' && (
          <>
            {' '}
            <button type="button" className="of-link" onClick={automatico} disabled={pending}>
              Volver al orden automático
            </button>
          </>
        )}
      </p>
      {error && <p className="err">{error}</p>}

      <div className="pn-photos of-grilla" style={{ marginTop: 14 }}>
        {lista.map((p, i) => (
          <div
            key={p.id}
            className={`pn-ph of-item${arrastrando === p.id ? ' of-arrastrando' : ''}${p.hidden ? ' oculta' : ''}`}
            style={{ background: p.color || undefined }}
            draggable={!pending}
            onDragStart={(e) => {
              setArrastrando(p.id);
              ultimo.current = '';
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', p.id);
            }}
            onDragOver={(e) => sobre(e, p.id)}
            onDrop={(e) => e.preventDefault()}
            onDragEnd={() => setArrastrando(null)}
          >
            <img src={p.thumb} alt="" loading="lazy" draggable={false} />
            <b className="of-num">{i + 1}</b>
            <span>{p.name}</span>
            <div className="of-flechas">
              <button type="button" aria-label="Mover antes" onClick={() => mover(i, i - 1)} disabled={i === 0 || pending}>
                ←
              </button>
              <button type="button" aria-label="Mover después" onClick={() => mover(i, i + 1)} disabled={i === lista.length - 1 || pending}>
                →
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
