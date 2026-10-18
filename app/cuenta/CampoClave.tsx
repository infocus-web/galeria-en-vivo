'use client';

import { useState } from 'react';

/** Campo de contraseña con botón para ver lo que se escribió. */
export default function CampoClave({
  name = 'password',
  autoComplete,
  minLength,
}: {
  name?: string;
  autoComplete: 'current-password' | 'new-password';
  minLength?: number;
}) {
  const [ver, setVer] = useState(false);
  return (
    <span className="ct-clave">
      <input type={ver ? 'text' : 'password'} name={name} required minLength={minLength} autoComplete={autoComplete} spellCheck={false} />
      <button type="button" onClick={() => setVer((v) => !v)} aria-pressed={ver} aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
        {ver ? 'Ocultar' : 'Mostrar'}
      </button>
    </span>
  );
}
