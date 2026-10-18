'use client';

import { useActionState } from 'react';
import { createEvent } from './actions';

/** `desde`: qué panel lo muestra; en /panel el evento siempre es del fotógrafo conectado. */
export default function NewEventForm({ desde = 'admin' }: { desde?: 'admin' | 'panel' }) {
  const [state, action, pending] = useActionState(createEvent, null);
  return (
    <form action={action} className="f">
      <input type="hidden" name="desde" value={desde} />
      <div className="cols2">
        <label>
          Nombre del evento
          <input type="text" name="name" placeholder="Ana & Juan" required maxLength={80} />
        </label>
        <label>
          Subtítulo (fecha, lugar)
          <input type="text" name="subtitle" placeholder="16 de octubre · Estancia La Linda" maxLength={120} />
        </label>
      </div>
      <div className="row">
        <label style={{ minWidth: 180 }}>
          Estilo
          <select name="theme" defaultValue="oscuro">
            <option value="oscuro">Oscuro</option>
            <option value="claro">Claro</option>
            <option value="celeste">Celeste</option>
          </select>
        </label>
        <button className="btn" disabled={pending} style={{ alignSelf: 'end' }}>
          {pending ? 'Creando…' : 'Crear evento'}
        </button>
      </div>
      {state?.error && <p className="err">{state.error}</p>}
    </form>
  );
}
