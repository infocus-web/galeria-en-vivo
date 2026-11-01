'use client';

import { useActionState } from 'react';
import { enviarConsulta } from '../actions';

export default function Consulta() {
  const [estado, accion, pending] = useActionState(enviarConsulta, null);
  if (estado?.ok)
    return (
      <p className="es-ok" role="status">
        Listo, recibimos tu consulta. Te respondemos a tu mail lo antes posible.
      </p>
    );
  return (
    <form action={accion} className="f" style={{ width: '100%', display: 'grid', gap: 10 }}>
      <label>
        Tu consulta
        <textarea name="mensaje" rows={4} required minLength={5} maxLength={4000} placeholder="Contanos qué necesitás…" style={{ width: '100%', resize: 'vertical', font: 'inherit', padding: '12px 14px', borderRadius: 12, border: '1px solid var(--line-2)', background: 'var(--card)', color: 'var(--fg)' }} />
      </label>
      {estado?.error && <p className="err">{estado.error}</p>}
      <div>
        <button className="btn" disabled={pending}>
          {pending ? 'Enviando…' : 'Enviar consulta'}
        </button>
      </div>
    </form>
  );
}
