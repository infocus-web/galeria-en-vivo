'use client';

import { useActionState } from 'react';
import { clientLogin } from './actions';

export default function ClienteLogin() {
  const [state, action, pending] = useActionState(clientLogin, null);
  return (
    <main className="login" data-theme="celeste" style={{ background: 'var(--bg)' }}>
      <form action={action} className="pn-card f" style={{ background: '#fff' }}>
        <h1 style={{ fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 32, color: 'var(--accent)' }}>
          Tu galería
        </h1>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: -6 }}>
          Entrá para elegir qué fotos ven tus invitados.
        </p>
        <label>
          Usuario
          <input type="text" name="user" autoFocus required autoComplete="username" autoCapitalize="none" />
        </label>
        <label>
          Clave
          <input type="password" name="pass" required autoComplete="current-password" />
        </label>
        {state?.error && <p className="err">{state.error}</p>}
        <button className="btn" disabled={pending} style={{ background: 'var(--accent)', color: '#fff' }}>
          {pending ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}
