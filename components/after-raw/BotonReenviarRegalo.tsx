'use client';

import { useActionState } from 'react';
import { reenviarRegalo, type EstadoClaveAdmin } from './acciones';

/** Botón «Reenviar regalo» del admin: muestra «Enviando…» y después si salió o no. */
export default function BotonReenviarRegalo({ id }: { id: string }) {
  const [estado, accion, enviando] = useActionState<EstadoClaveAdmin, FormData>(reenviarRegalo, null);
  return (
    <form action={accion} className="ar-clave-form">
      <input type="hidden" name="id" value={id} />
      <button className="btn ghost" disabled={enviando}>
        {enviando ? 'Enviando…' : 'Reenviar regalo'}
      </button>
      {!enviando && estado?.ok && <p className="ar-aviso-ok" role="status">✓ {estado.ok}</p>}
      {!enviando && estado?.error && <p className="ar-aviso-error" role="alert">{estado.error}</p>}
    </form>
  );
}
