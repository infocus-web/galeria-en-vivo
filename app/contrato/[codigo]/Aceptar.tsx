'use client';

import { useActionState } from 'react';
import { aceptarContrato } from './actions';
import './aceptar.css';

export default function Aceptar({ codigo, cliente }: { codigo: string; cliente: string }) {
  const [estado, accion, pending] = useActionState(aceptarContrato.bind(null, codigo), null);

  if (estado?.ok)
    return (
      <section className="acp no-imprimir" role="status">
        <h2>¡Listo, contrato aceptado!</h2>
        <p>Quedó registrado con fecha y hora. Te llega una copia por correo si lo dejaste cargado.</p>
        <button type="button" className="acp-btn" onClick={() => location.reload()}>
          Ver contrato aceptado
        </button>
      </section>
    );

  return (
    <form action={accion} className="acp no-imprimir">
      <h2>Aceptar el contrato</h2>
      <fieldset>
        <legend>¿Autorizás que use algunas fotos en mi portfolio y redes?</legend>
        <label className="acp-op">
          <input type="radio" name="uso" value="si" required /> Sí, autorizo
        </label>
        <label className="acp-op">
          <input type="radio" name="uso" value="no" /> No, prefiero que sean privadas
        </label>
      </fieldset>
      <label>
        Tu nombre y apellido
        <input type="text" name="nombre" required defaultValue={cliente} maxLength={120} autoComplete="name" />
      </label>
      <label>
        Tu DNI
        <input type="text" name="dni" required inputMode="numeric" maxLength={20} />
      </label>
      <label className="acp-op">
        <input type="checkbox" name="acepto" required /> Leí el contrato completo y acepto sus condiciones.
      </label>
      <button className="acp-btn" disabled={pending}>
        {pending ? 'Registrando…' : 'Acepto el contrato'}
      </button>
      {estado?.error && (
        <p className="acp-err" role="alert">
          {estado.error}
        </p>
      )}
      <p className="acp-nota">Al aceptar se registran tu nombre, DNI, la fecha, la hora y la conexión desde la que aceptaste.</p>
    </form>
  );
}

