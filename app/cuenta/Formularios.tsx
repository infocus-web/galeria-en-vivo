'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { ingresar, registrarse, type EstadoCuenta } from './actions';

function Aviso({ estado }: { estado: EstadoCuenta }) {
  if (estado?.error)
    return (
      <p className="err" role="alert">
        {estado.error}
      </p>
    );
  return null;
}

export function FormIngreso({ linkVencido }: { linkVencido?: boolean }) {
  const [estado, accion, pending] = useActionState(ingresar, null);
  return (
    <form action={accion} className="f">
      {linkVencido && !estado && (
        <p className="ct-nota">El link de confirmación no funcionó o ya venció. Ingresá con tu mail y contraseña.</p>
      )}
      <label>
        Mail
        <input type="email" name="email" required autoComplete="email" autoFocus />
      </label>
      <label>
        Contraseña
        <input type="password" name="password" required autoComplete="current-password" />
      </label>
      <Aviso estado={estado} />
      <button className="btn ct-btn" disabled={pending}>
        {pending ? 'Ingresando…' : 'Ingresar'}
      </button>
      <p className="ct-alt">
        ¿Todavía no tenés cuenta? <Link href="/registro">Registrate</Link>
      </p>
    </form>
  );
}

export function FormRegistro() {
  const [estado, accion, pending] = useActionState(registrarse, null);

  if (estado?.ok)
    return (
      <div className="ct-listo" role="status">
        <h2>Revisá tu mail</h2>
        <p>{estado.ok}</p>
        <p className="ct-alt">Si no aparece en unos minutos, mirá en la carpeta de spam.</p>
      </div>
    );

  return (
    <form action={accion} className="f">
      <label>
        Nombre de tu estudio
        <input type="text" name="nombre" required maxLength={80} autoComplete="organization" placeholder="Estudio Luz" autoFocus />
      </label>
      <label>
        Mail
        <input type="email" name="email" required autoComplete="email" />
      </label>
      <label>
        <span>
          WhatsApp <span className="ct-opt">opcional, lo ven tus clientes</span>
        </span>
        <input type="tel" name="whatsapp" autoComplete="tel" placeholder="11 5555-5555" />
      </label>
      <label>
        <span>
          Contraseña <span className="ct-opt">al menos 8 caracteres</span>
        </span>
        <input type="password" name="password" required minLength={8} autoComplete="new-password" />
      </label>
      <Aviso estado={estado} />
      <button className="btn ct-btn" disabled={pending}>
        {pending ? 'Creando la cuenta…' : 'Crear mi cuenta'}
      </button>
      <p className="ct-alt">
        ¿Ya tenés cuenta? <Link href="/ingresar">Ingresá</Link>
      </p>
    </form>
  );
}
