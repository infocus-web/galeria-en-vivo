'use client';

import { useActionState } from 'react';
import { login } from '../actions';
import CampoClave from '../../cuenta/CampoClave';

/** Entrada del administrador de la plataforma: mismo diseño que la de los fotógrafos. */
export default function LoginPage() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <main className="ct" data-theme="oscuro">
      <span className="ct-marca">Fotos en vivo</span>
      <section className="ct-card">
        <h1>Administración</h1>
        <p className="ct-bajada">Acceso del administrador de la plataforma. Los fotógrafos entran por «Ingresar».</p>
        <form action={action} className="f">
          <label>
            Contraseña
            <CampoClave autoComplete="current-password" />
          </label>
          {state?.error && (
            <p className="err" role="alert">
              {state.error}
            </p>
          )}
          <button className="btn ct-btn" disabled={pending}>
            {pending ? 'Entrando…' : 'Entrar'}
          </button>
          <p className="ct-alt">
            Lo habitual es entrar con tu cuenta en <a href="/ingresar">Ingresar</a>: ahí tenés todo, incluida la plataforma. Esta
            contraseña queda como respaldo.
          </p>
        </form>
      </section>
    </main>
  );
}
