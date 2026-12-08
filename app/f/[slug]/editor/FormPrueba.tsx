'use client';

import { useActionState } from 'react';
import type { EstadoPrueba } from './actions';
import CampoClave from '../../../cuenta/CampoClave';

type Accion = (estado: EstadoPrueba, f: FormData) => Promise<EstadoPrueba>;

/** Alta para la prueba gratis (nombre, correo y contraseña) o ingreso para volver a descargar. */
export default function FormPrueba({ accion, boton, conNombre = true, olvide }: { accion: Accion; boton: string; conNombre?: boolean; olvide?: string }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  return (
    <form action={enviar} className="pf-form pf-ed-form">
      {conNombre && (
        <label>
          Nombre
          <input name="nombre" autoComplete="name" required maxLength={100} />
        </label>
      )}
      <label>
        Correo
        <input name="email" type="email" autoComplete="email" required maxLength={120} />
      </label>
      <label>
        Contraseña {conNombre && <small>(la vas a usar en Lightroom)</small>}
        <CampoClave autoComplete={conNombre ? 'new-password' : 'current-password'} minLength={8} />
      </label>
      <input name="web" tabIndex={-1} autoComplete="off" className="pf-trampa" aria-hidden />
      {estado?.error && <p className="pf-err">{estado.error}</p>}
      {olvide && (
        <p className="pf-ed-olvide">
          <a href={olvide}>¿Olvidaste tu contraseña?</a>
        </p>
      )}
      <button className="pf-btn" disabled={enviando}>
        {enviando ? 'Un momento…' : boton}
      </button>
    </form>
  );
}
