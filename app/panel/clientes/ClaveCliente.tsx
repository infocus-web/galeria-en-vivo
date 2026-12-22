'use client';

import { useState, useTransition } from 'react';
import { igualarClave, probarClave } from './actions';

/**
 * Probar una clave contra los eventos del cliente, o ponerle la misma a todos (para que los vea juntos al entrar).
 */
export default function ClaveCliente({ usuario, eventos }: { usuario: string; eventos: { id: string; name: string }[] }) {
  const [clave, setClave] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pending, start] = useTransition();

  const probar = () =>
    start(async () => {
      const r = await probarClave(usuario, clave);
      if (r.error) return setMsg({ ok: false, texto: r.error });
      const si = new Set(r.coinciden);
      const no = eventos.filter((e) => !si.has(e.id));
      setMsg(
        !no.length
          ? { ok: true, texto: `Con esa clave entra a sus ${eventos.length} eventos.` }
          : si.size === 0
            ? { ok: false, texto: 'Esa clave no entra a ninguno de sus eventos.' }
            : { ok: false, texto: `Con esa clave NO entra a: ${no.map((e) => e.name).join(', ')}.` }
      );
    });

  const igualar = () => {
    if (!confirm(`¿Poner esta clave en los ${eventos.length} eventos de ${usuario}? La clave anterior deja de funcionar.`)) return;
    start(async () => {
      const r = await igualarClave(usuario, clave);
      setMsg(
        r.error
          ? { ok: false, texto: r.error }
          : { ok: true, texto: `Listo: los ${r.listo} eventos tienen la misma clave. Pasásela al cliente; si ya estaba adentro, que toque «Salir» y vuelva a entrar.` }
      );
    });
  };

  return (
    <div className="f cl-clave">
      <label htmlFor={`clave-${usuario}`}>Clave</label>
      <div className="cl-clave-fila">
        <input
          id={`clave-${usuario}`}
          type="text"
          value={clave}
          onChange={(e) => {
            setClave(e.target.value);
            setMsg(null);
          }}
          autoComplete="off"
          spellCheck={false}
          placeholder="La clave del cliente"
        />
        <button type="button" className="btn ghost" disabled={pending || !clave} onClick={probar}>
          Probar
        </button>
        {eventos.length > 1 && (
          <button type="button" className="btn" disabled={pending || clave.trim().length < 4} onClick={igualar}>
            Poner en todos
          </button>
        )}
      </div>
      {msg && (
        <p className={`cl-msg${msg.ok ? ' ok' : ''}`} role="status">
          {msg.texto}
        </p>
      )}
    </div>
  );
}
