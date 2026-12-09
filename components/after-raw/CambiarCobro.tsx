'use client';

import { useActionState } from 'react';
import { moverCobro, type EstadoCobro } from './acciones';

/** «Cambiar fecha del próximo cobro» de una suscripción, con aviso de si Mercado Pago lo aceptó. */
export default function CambiarCobro({ id, sub, actual }: { id: string; sub: string; actual: string | null }) {
  const [estado, accion, enviando] = useActionState<EstadoCobro, FormData>(moverCobro, null);
  const valor = actual ? new Date(actual).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }) : '';
  return (
    <form action={accion} className="ar-clave-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="sub" value={sub} />
      <label className="ar-cobro">
        Próximo cobro: <input type="date" name="fecha" defaultValue={valor} required />
      </label>
      <button className="btn ghost" disabled={enviando}>
        {enviando ? 'Cambiando…' : 'Cambiar fecha'}
      </button>
      {!enviando && estado?.ok && <p className="ar-aviso-ok" role="status">✓ {estado.ok}</p>}
      {!enviando && estado?.error && <p className="ar-aviso-error" role="alert">{estado.error}</p>}
    </form>
  );
}
