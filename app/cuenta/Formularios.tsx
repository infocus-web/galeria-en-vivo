'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { ingresar, nuevaClave, pedirRecuperacion, registrarse, type EstadoCuenta } from './actions';
import CampoClave from './CampoClave';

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
        <p className="ct-nota">
          No pudimos abrir tu sesión desde el link. Si era el mail de confirmación, tu cuenta ya quedó confirmada: ingresá con tu mail
          y contraseña. Si era para cambiar la contraseña, pedí un link nuevo.
        </p>
      )}
      <label>
        Mail
        <input type="email" name="email" required autoComplete="email" autoFocus />
      </label>
      <label>
        Contraseña
        <CampoClave autoComplete="current-password" />
      </label>
      <Link href="/recuperar" className="ct-olvide">
        Olvidé mi contraseña
      </Link>
      <Aviso estado={estado} />
      <button className="btn ct-btn" disabled={pending}>
        {pending ? 'Ingresando…' : 'Ingresar'}
      </button>
      <p className="ct-alt">
        ¿Todavía no tenés cuenta? <Link href="/registro">Registrate</Link>
      </p>
      <p className="ct-alt">
        ¿Te pasaron un usuario para ver tus fotos? <Link href="/cliente">Entrá acá</Link>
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
          Instagram o web <span className="ct-opt">opcional</span>
        </span>
        <input type="text" name="instagram" autoComplete="url" placeholder="@estudioluz" autoCapitalize="none" spellCheck={false} maxLength={200} />
      </label>
      <label>
        <span>
          Contraseña <span className="ct-opt">al menos 8 caracteres</span>
        </span>
        <CampoClave autoComplete="new-password" minLength={8} />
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

export function FormRecuperar() {
  const [estado, accion, pending] = useActionState(pedirRecuperacion, null);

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
        Mail de tu cuenta
        <input type="email" name="email" required autoComplete="email" autoFocus />
      </label>
      <Aviso estado={estado} />
      <button className="btn ct-btn" disabled={pending}>
        {pending ? 'Enviando…' : 'Mandarme el link'}
      </button>
      <p className="ct-alt">
        <Link href="/ingresar">Volver a ingresar</Link>
      </p>
    </form>
  );
}

export function FormNuevaClave() {
  const [estado, accion, pending] = useActionState(nuevaClave, null);
  return (
    <form action={accion} className="f">
      <label>
        <span>
          Contraseña nueva <span className="ct-opt">al menos 8 caracteres</span>
        </span>
        <CampoClave autoComplete="new-password" minLength={8} />
      </label>
      <label>
        Repetila
        <CampoClave name="repetir" autoComplete="new-password" minLength={8} />
      </label>
      <Aviso estado={estado} />
      <button className="btn ct-btn" disabled={pending}>
        {pending ? 'Guardando…' : 'Guardar y entrar'}
      </button>
    </form>
  );
}
