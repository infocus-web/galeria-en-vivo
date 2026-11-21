'use client';

import { useActionState } from 'react';
import { guardarBio } from './actions';

export default function FormBio({ bio }: { bio: string }) {
  const [estado, accion, pending] = useActionState(guardarBio, null);
  return (
    <form action={accion} className="f">
      <label>
        Un párrafo sobre vos y tu forma de trabajar (aparece en el portfolio)
        <textarea
          name="bio"
          rows={5}
          maxLength={1200}
          defaultValue={bio}
          placeholder="Soy fotógrafo de eventos y retratos. Me gusta contar cada historia con fotos naturales…"
        />
      </label>
      <div className="row">
        <button className="btn" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {estado?.ok && !pending && <span className="es-ok">Guardado</span>}
        {estado?.error && (
          <span className="err" role="alert">
            {estado.error}
          </span>
        )}
      </div>
    </form>
  );
}
