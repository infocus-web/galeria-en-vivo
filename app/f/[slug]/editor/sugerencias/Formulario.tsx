'use client';

import { useActionState } from 'react';
import type { EstadoSugerencia } from './acciones';

type Accion = (estado: EstadoSugerencia, f: FormData) => Promise<EstadoSugerencia>;

export function FormSugerencia({ accion, origen }: { accion: Accion; origen: string }) {
  const [estado, enviar, enviando] = useActionState(accion, null);
  if (estado?.ok) return <p className="pf-ed-aviso">{estado.ok}</p>;
  return (
    <form action={enviar} className="pf-form pf-ed-form">
      <label>
        Tu email
        <input name="email" type="email" autoComplete="email" required maxLength={120} />
      </label>
      <label>
        Tu idea, mejora o problema
        <textarea name="texto" required minLength={5} maxLength={4000} rows={7} placeholder="Ej.: me gustaría que el encuadre automático también funcione con fotos verticales." />
      </label>
      <input type="hidden" name="origen" value={origen} />
      <input name="web" tabIndex={-1} autoComplete="off" className="pf-trampa" aria-hidden />
      {estado?.error && <p className="pf-err">{estado.error}</p>}
      <button className="pf-btn" disabled={enviando}>
        {enviando ? 'Enviando…' : 'Enviar sugerencia'}
      </button>
    </form>
  );
}
