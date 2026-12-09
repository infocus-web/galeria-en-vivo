'use client';

import { useActionState } from 'react';
import { mandarClave, type EstadoClaveAdmin } from './acciones';

/** Botón «Mandar email de contraseña» del admin: muestra «Enviando…» y después si salió o no. */
export default function BotonClave({ id }: { id: string }) {
  const [estado, accion, enviando] = useActionState<EstadoClaveAdmin, FormData>(mandarClave, null);
  return (
    <form action={accion} className="ar-clave-form">
      <input type="hidden" name="id" value={id} />
      <button className="btn ghost" disabled={enviando}>
        {enviando ? 'Enviando…' : estado?.ok ? 'Mandar de nuevo' : 'Mandar email de contraseña'}
      </button>
      {!enviando && estado?.ok && <p className="ar-aviso-ok" role="status">✓ {estado.ok}</p>}
      {!enviando && estado?.error && <p className="ar-aviso-error" role="alert">{estado.error}</p>}
    </form>
  );
}
