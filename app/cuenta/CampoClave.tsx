'use client';

import { useState } from 'react';
import './campo-clave.css';

/** Campo de contraseña con un ojito para ver u ocultar lo que se escribió. */
export default function CampoClave({
  name = 'password',
  autoComplete,
  minLength,
  autoFocus,
}: {
  name?: string;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
  autoFocus?: boolean;
}) {
  const [ver, setVer] = useState(false);
  return (
    <span className="ct-clave">
      <input
        type={ver ? 'text' : 'password'}
        name={name}
        required
        minLength={minLength}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        spellCheck={false}
        autoCapitalize="none"
      />
      <button
        type="button"
        onClick={() => setVer((v) => !v)}
        aria-pressed={ver}
        aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        title={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {ver && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}
