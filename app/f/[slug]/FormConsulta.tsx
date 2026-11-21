'use client';

import { useActionState, useState } from 'react';
import { enviarConsulta } from './actions';

export default function FormConsulta({
  fotografoId,
  servicios,
  inicial,
  wa,
}: {
  fotografoId: string;
  servicios: string[];
  inicial: string;
  wa: string | null;
}) {
  const [estado, accion, pending] = useActionState(enviarConsulta.bind(null, fotografoId), null);
  const [t0] = useState(() => Date.now());

  if (estado?.ok)
    return (
      <div className="pf-form pf-gracias" role="status">
        <h3>¡Gracias por escribir!</h3>
        <p>Recibí tu consulta y te respondo a la brevedad.</p>
        {wa && (
          <a href={wa} className="pf-btn pf-btn-2" target="_blank" rel="noopener noreferrer">
            ¿Es urgente? Escribime por WhatsApp
          </a>
        )}
      </div>
    );

  return (
    <form action={accion} className="pf-form">
      <input type="hidden" name="t0" value={t0} />
      <label className="pf-trampa" aria-hidden>
        Web
        <input type="text" name="web" tabIndex={-1} autoComplete="off" />
      </label>
      <div className="pf-form-2">
        <label>
          Nombre
          <input type="text" name="nombre" required maxLength={100} autoComplete="name" />
        </label>
        <label>
          WhatsApp
          <input type="tel" name="telefono" maxLength={40} autoComplete="tel" placeholder="11 5555 5555" />
        </label>
      </div>
      <div className="pf-form-2">
        <label>
          Correo
          <input type="email" name="email" maxLength={120} autoComplete="email" />
        </label>
        <label>
          Fecha del evento
          <input type="date" name="fecha" />
        </label>
      </div>
      {servicios.length > 0 && (
        <label>
          ¿Qué necesitás?
          <select name="servicio" defaultValue={inicial}>
            <option value="">Elegí una opción</option>
            {servicios.map((s) => (
              <option key={s}>{s}</option>
            ))}
            <option>Otro</option>
          </select>
        </label>
      )}
      <label>
        Contame un poco
        <textarea name="mensaje" rows={4} maxLength={2000} placeholder="Lugar, cantidad de invitados, horario…" />
      </label>
      <button className="pf-btn" disabled={pending}>
        {pending ? 'Enviando…' : 'Enviar consulta'}
      </button>
      {estado?.error && (
        <p className="pf-err" role="alert">
          {estado.error}
        </p>
      )}
    </form>
  );
}
