'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { cambiarClaveCliente } from '../actions';

/** Botón «Cambiar clave» con un panelito que se abre debajo. */
export default function CambiarClave() {
  const [abierto, setAbierto] = useState(false);
  const [estado, accion, pending] = useActionState(cambiarClaveCliente, null);
  const caja = useRef<HTMLDivElement>(null);

  // Se cierra con Escape o tocando afuera
  useEffect(() => {
    if (!abierto) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    const onClick = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setAbierto(false);
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [abierto]);

  return (
    <div className="cc" ref={caja}>
      <button type="button" className="btn ghost" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto}>
        Cambiar clave
      </button>
      {abierto && (
        <div className="cc-pop" role="dialog" aria-label="Cambiar clave">
          {estado?.ok ? (
            <div className="cc-ok">
              <p>Listo, tu clave quedó cambiada. La próxima vez entrá con la nueva.</p>
              <button type="button" className="btn" onClick={() => setAbierto(false)}>
                Cerrar
              </button>
            </div>
          ) : (
            <form action={accion} className="f">
              <label>
                Clave actual
                <input type="password" name="actual" autoComplete="current-password" required autoFocus />
              </label>
              <label>
                Clave nueva (mínimo 6)
                <input type="password" name="nueva" autoComplete="new-password" minLength={6} required />
              </label>
              <label>
                Repetí la clave nueva
                <input type="password" name="repetir" autoComplete="new-password" minLength={6} required />
              </label>
              {estado?.error && (
                <p className="err" role="alert">
                  {estado.error}
                </p>
              )}
              <button className="btn" disabled={pending}>
                {pending ? 'Guardando…' : 'Guardar clave nueva'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
