'use client';

import { useActionState } from 'react';
import { clientLogin } from './actions';
import CampoClave from '../cuenta/CampoClave';

/** Entrada del cliente que contrató el evento: mismo diseño que la del fotógrafo. */
export default function ClienteLogin() {
  const [state, action, pending] = useActionState(clientLogin, null);
  return (
    <main className="ct" data-theme="oscuro">
      <span className="ct-marca">Fotos en vivo</span>
      <section className="ct-card">
        <h1>Tu galería</h1>
        <p className="ct-bajada">Entrá con el usuario y la clave que te pasó tu fotógrafo para elegir qué fotos ven tus invitados.</p>
        <form action={action} className="f">
          <label>
            Usuario
            <input type="text" name="user" defaultValue={state?.user ?? ''} key={state?.user} autoFocus required autoComplete="username" autoCapitalize="none" spellCheck={false} />
          </label>
          <label>
            Clave
            <CampoClave name="pass" autoComplete="current-password" />
          </label>
          {state?.error && (
            <p className="err" role="alert">
              {state.error}
            </p>
          )}
          <button className="btn ct-btn" disabled={pending}>
            {pending ? 'Entrando…' : 'Entrar'}
          </button>
          <p className="ct-alt">¿Te olvidaste la clave? Pedile una nueva a tu fotógrafo.</p>
        </form>
      </section>
    </main>
  );
}
