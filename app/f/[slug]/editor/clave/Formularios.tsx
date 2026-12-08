'use client';

import { useActionState } from 'react';
import CampoClave from '../../../../cuenta/CampoClave';
import type { EstadoClave } from './acciones';

type Accion = (estado: EstadoClave, f: FormData) => Promise<EstadoClave>;

export function FormPedir({ accion }: { accion: Accion }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  if (estado?.ok) return <p className="pf-ed-aviso">{estado.ok}</p>;
  return (
    <form action={enviar} className="pf-form pf-ed-form">
      <label>
        Tu email
        <input name="email" type="email" autoComplete="email" required maxLength={120} />
      </label>
      <input name="web" tabIndex={-1} autoComplete="off" className="pf-trampa" aria-hidden />
      {estado?.error && <p className="pf-err">{estado.error}</p>}
      <button className="pf-btn" disabled={enviando}>
        {enviando ? 'Un momento…' : 'Mandame el email'}
      </button>
    </form>
  );
}

export function FormNueva({ accion, volver }: { accion: Accion; volver: string }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  if (estado?.ok)
    return (
      <p className="pf-ed-aviso">
        {estado.ok} <a href={volver}>Ir a descargar</a>
      </p>
    );
  return (
    <form action={enviar} className="pf-form pf-ed-form">
      <label>
        Contraseña nueva
        <CampoClave autoComplete="new-password" minLength={8} />
      </label>
      <label>
        Repetila
        <CampoClave name="password2" autoComplete="new-password" minLength={8} />
      </label>
      {estado?.error && <p className="pf-err">{estado.error}</p>}
      <button className="pf-btn" disabled={enviando}>
        {enviando ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </form>
  );
}
