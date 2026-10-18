'use client';

import { useActionState } from 'react';
import { aprobarVinculo } from './actions';

export default function FormVincular({ codigo }: { codigo: string }) {
  const [estado, accion, pending] = useActionState(aprobarVinculo, null);

  if (estado && !estado.error)
    return (
      <div className="vn-listo" role="status">
        <h3>Listo, quedó vinculada</h3>
        <p>
          {estado.equipo ? (
            <>
              La notebook <b>{estado.equipo}</b> ya
            </>
          ) : (
            'El programa ya'
          )}{' '}
          puede subir fotos a tus eventos. Volvé a la notebook: en unos segundos te muestra la lista de eventos.
        </p>
      </div>
    );

  return (
    <form action={accion} className="f">
      <label>
        Código que muestra el programa
        <input
          type="text"
          name="codigo"
          className="vn-codigo"
          defaultValue={codigo}
          required
          maxLength={9}
          placeholder="ABCD-2345"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          autoFocus={!codigo}
        />
      </label>
      {estado?.error && (
        <p className="err" role="alert">
          {estado.error}
        </p>
      )}
      <button className="btn" disabled={pending} autoFocus={!!codigo}>
        {pending ? 'Vinculando…' : 'Vincular esta notebook'}
      </button>
    </form>
  );
}
