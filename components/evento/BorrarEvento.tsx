'use client';

import { useActionState } from 'react';
import { deleteEvent } from '@/app/admin/actions';

export default function BorrarEvento({ id, desde }: { id: string; desde: 'admin' | 'panel' }) {
  const [state, action, pending] = useActionState(deleteEvent, null);

  return (
    <form action={action} className="f">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="desde" value={desde} />
      <label>
        Borra el evento y todas sus fotos para siempre. Escribí BORRAR para confirmar.
        <input type="text" name="confirm" required autoComplete="off" autoCapitalize="characters" />
      </label>
      {state?.error && (
        <p role="alert" style={{ color: '#ff7b7b', margin: 0 }}>
          {state.error}
        </p>
      )}
      <div>
        <button className="btn danger" disabled={pending}>
          {pending ? 'Borrando…' : 'Borrar evento'}
        </button>
      </div>
    </form>
  );
}
