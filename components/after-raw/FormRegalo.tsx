'use client';

import { startTransition, useActionState, useRef } from 'react';
import CampoClave from '@/app/cuenta/CampoClave';
import { entrarAdmin, regalar } from './acciones';

export function FormRegalo() {
  const [estado, accion, pending] = useActionState(regalar, null);
  const form = useRef<HTMLFormElement>(null);
  return (
    <>
      <form
        ref={form}
        className="f ar-regalo"
        onSubmit={(e) => {
          e.preventDefault();
          const datos = new FormData(e.currentTarget);
          startTransition(() => accion(datos));
        }}
      >
        <label>
          Correo de la persona
          <input type="email" name="email" required autoComplete="off" placeholder="nombre@gmail.com" />
        </label>
        <label>
          Por cuánto tiempo
          <select name="meses" defaultValue="1">
            <option value="1">1 mes</option>
            <option value="3">3 meses</option>
            <option value="6">6 meses</option>
            <option value="12">1 año</option>
            <option value="siempre">Para siempre</option>
          </select>
        </label>
        <label>
          Nota (opcional, solo la ves vos)
          <input type="text" name="nota" maxLength={200} placeholder="Ej.: alumno del taller" />
        </label>
        <div className="row cm-acc">
          <button className="btn" disabled={pending}>
            {pending ? 'Regalando…' : 'Regalar After RAW'}
          </button>
          {estado?.error && (
            <span className="err" role="alert">
              {estado.error}
            </span>
          )}
        </div>
      </form>
      {estado?.ok && !pending && (
        <div className="ar-hecho" role="status">
          <p className="es-ok">{estado.ok}</p>
          {estado.enviado ? (
            <p>
              Le mandé un email desde hola@afterraw.app con el regalo, un botón para elegir su contraseña y los pasos para descargar el programa y
              entrar en Lightroom. Si no lo ve, que revise Spam o Promociones.
            </p>
          ) : estado.clave ? (
            <p>
              No pude mandarle el email, así que pasale estos datos (la contraseña se muestra solo esta vez):
              <br />
              Correo: <b>{estado.email}</b>
              <br />
              Contraseña: <b className="ar-clave">{estado.clave}</b>
              <br />
              Descarga el programa en <b>afterraw.app/listo</b> y entra con esos mismos datos en Lightroom.
            </p>
          ) : (
            <p>
              No pude mandarle el email. Ya tenía cuenta: si no sabe su contraseña, que la elija en afterraw.app/clave. El programa lo baja en
              afterraw.app/listo.
            </p>
          )}
        </div>
      )}
    </>
  );
}

export function FormEntrar() {
  const [estado, accion, pending] = useActionState(entrarAdmin, null);
  return (
    <form action={accion} className="f ar-regalo">
      <label>
        Correo
        <input type="email" name="email" required autoComplete="email" />
      </label>
      <label>
        Contraseña
        <CampoClave autoComplete="current-password" />
      </label>
      <div className="row cm-acc">
        <button className="btn" disabled={pending}>
          {pending ? 'Entrando…' : 'Entrar'}
        </button>
        {estado?.error && (
          <span className="err" role="alert">
            {estado.error}
          </span>
        )}
      </div>
    </form>
  );
}
