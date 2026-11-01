'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { deletePhoto, deletePhotos } from '@/app/admin/actions';
import OrdenarFotos, { ordenGaleria } from './OrdenarFotos';

export type FotoPanel = {
  id: string;
  thumb: string;
  name: string;
  color: string | null;
  hidden?: boolean;
  to_print?: boolean;
  /** Para el modo «Ordenar» */
  pos?: number | null;
  tomada?: string | null;
  at?: string;
};

/**
 * Grilla de fotos del panel del evento. Se borran de a una (✕) o en el modo «Seleccionar»,
 * marcando varias o todas y confirmando una vez.
 */
export default function FotosPanel({
  eventId,
  fotos,
  total,
  orden = 'desc',
}: {
  eventId: string;
  fotos: FotoPanel[];
  total: number;
  orden?: 'asc' | 'desc' | 'manual';
}) {
  const [eligiendo, setEligiendo] = useState(false);
  const [ordenando, setOrdenando] = useState(false);
  // La grilla muestra las fotos en el mismo orden que la galería de los invitados
  const enOrden = useMemo(() => ordenGaleria(fotos, orden), [fotos, orden]);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [confirmar, setConfirmar] = useState(false);
  const [pending, start] = useTransition();
  const [aviso, setAviso] = useState('');

  // La confirmación se cancela sola si no se toca en unos segundos
  useEffect(() => {
    if (!confirmar) return;
    const t = setTimeout(() => setConfirmar(false), 4000);
    return () => clearTimeout(t);
  }, [confirmar]);

  const alternar = (id: string) =>
    setMarcadas((prev) => {
      const s = new Set(prev);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });

  const salir = () => {
    setEligiendo(false);
    setMarcadas(new Set());
    setConfirmar(false);
  };

  const borrar = () => {
    if (!confirmar) return setConfirmar(true);
    const ids = [...marcadas];
    start(async () => {
      const r = await deletePhotos(eventId, ids);
      setAviso(`${r.borradas} ${r.borradas === 1 ? 'foto borrada' : 'fotos borradas'}`);
      salir();
    });
  };

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(''), 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  const n = marcadas.size;
  const todas = n === fotos.length && n > 0;

  if (ordenando)
    return (
      <OrdenarFotos
        eventId={eventId}
        fotos={fotos}
        orden={orden}
        alTerminar={(texto) => {
          setOrdenando(false);
          if (texto) setAviso(texto);
        }}
      />
    );

  return (
    <>
      <div className="fp-cab">
        <h2 style={{ margin: 0 }}>
          Fotos · {total}
          {total > fotos.length ? ` (mostrando las últimas ${fotos.length})` : ''}
        </h2>
        {fotos.length > 0 &&
          (eligiendo ? (
            <button className="btn ghost fp-chico" onClick={salir} disabled={pending}>
              Cancelar
            </button>
          ) : (
            <div className="row" style={{ gap: 6 }}>
              {fotos.length > 1 && (
                <button className="btn ghost fp-chico" onClick={() => setOrdenando(true)}>
                  Ordenar
                </button>
              )}
              <button className="btn ghost fp-chico" onClick={() => setEligiendo(true)}>
                Seleccionar
              </button>
            </div>
          ))}
      </div>

      {eligiendo && (
        <div className="fp-barra" role="toolbar" aria-label="Fotos seleccionadas">
          <span>{n ? `${n} ${n === 1 ? 'seleccionada' : 'seleccionadas'}` : 'Tocá las fotos que querés borrar'}</span>
          <div className="row">
            <button className="btn ghost fp-chico" onClick={() => setMarcadas(todas ? new Set() : new Set(fotos.map((f) => f.id)))} disabled={pending}>
              {todas ? 'Ninguna' : 'Todas'}
            </button>
            <button className={`btn fp-chico ${confirmar ? 'fp-confirmar' : 'danger'}`} onClick={borrar} disabled={!n || pending}>
              {pending ? 'Borrando…' : confirmar ? `Sí, borrar ${n} para siempre` : `Borrar ${n || ''}`.trim()}
            </button>
          </div>
        </div>
      )}
      {aviso && (
        <p className="fp-aviso" role="status">
          {aviso}
        </p>
      )}

      {fotos.length === 0 ? (
        <p style={{ color: 'var(--muted)', marginTop: 14 }}>Todavía no hay fotos. Subilas desde «Subir fotos».</p>
      ) : (
        <div className={`pn-photos${eligiendo ? ' eligiendo' : ''}`} style={{ marginTop: 14 }}>
          {enOrden.map((p, i) => {
            const sel = marcadas.has(p.id);
            return (
              <div
                key={p.id}
                className={`pn-ph${p.hidden ? ' oculta' : ''}${sel ? ' sel' : ''}`}
                style={{ background: p.color || undefined }}
                onClick={eligiendo ? () => alternar(p.id) : undefined}
                role={eligiendo ? 'checkbox' : undefined}
                aria-checked={eligiendo ? sel : undefined}
                tabIndex={eligiendo ? 0 : undefined}
                onKeyDown={eligiendo ? (e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), alternar(p.id)) : undefined}
              >
                <img src={p.thumb} alt="" loading="lazy" />
                {orden === 'manual' && <b className="of-num">{i + 1}</b>}
                <span>
                  {p.name}
                  {p.hidden ? ' · oculta' : ''}
                  {p.to_print ? ' · 🖨' : ''}
                </span>
                {eligiendo ? (
                  <i className="fp-check" aria-hidden />
                ) : (
                  <form action={deletePhoto}>
                    <input type="hidden" name="id" value={p.id} />
                    <button title="Quitar de la galería" aria-label="Quitar foto">
                      ✕
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
