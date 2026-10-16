'use client';

import { useActionState } from 'react';
import { login } from '../actions';

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <main className="login">
      <form action={action} className="ad-card f">
        <h1 style={{ fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 32 }}>Galería en vivo</h1>
        <label>
          Contraseña
          <input type="password" name="password" autoFocus required autoComplete="current-password" />
        </label>
        {state?.error && <p className="err">{state.error}</p>}
        <button className="btn" disabled={pending}>
          {pending ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
