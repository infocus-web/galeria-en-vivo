'use client';

import { useActionState } from 'react';
import { extenderLicencia, type EstadoCobro } from './acciones';

const dia = (x: string) => new Date(x).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/**
 * «Extender hasta»: hasta cuándo tiene After RAW una cuenta. Mercado Pago no deja mover la fecha de cobro,
 * así que con una suscripción activa se elige si le sigue cobrando o si se cancela.
 */
export default function ExtenderLicencia({ id, sub, vence }: { id: string; sub: string | null; vence: string | null }) {
  const [estado, accion, enviando] = useActionState<EstadoCobro, FormData>(extenderLicencia, null);
  const hoy = dia(new Date().toISOString());
  const valor = vence && dia(vence) >= hoy ? dia(vence) : '';
  return (
    <form action={accion} className="ar-clave-form">
      <input type="hidden" name="id" value={id} />
      {sub && <input type="hidden" name="sub" value={sub} />}
      <label className="ar-cobro">
        Tiene After RAW hasta: <input type="date" name="fecha" defaultValue={valor} min={hoy} required />
      </label>
      {sub && (
        <fieldset className="ar-cobros">
          <legend>Mercado Pago no deja mover la fecha de cobro. ¿Qué hacemos con los cobros?</legend>
          <label>
            <input type="radio" name="cobros" value="seguir" required /> Que le siga cobrando todos los meses
          </label>
          <label>
            <input type="radio" name="cobros" value="cancelar" /> Que no le cobre más (cancela la suscripción, no se puede deshacer)
          </label>
        </fieldset>
      )}
      <button className="btn ghost" disabled={enviando}>
        {enviando ? 'Guardando…' : 'Extender'}
      </button>
      {!enviando && estado?.ok && <p className="ar-aviso-ok" role="status">✓ {estado.ok}</p>}
      {!enviando && estado?.error && <p className="ar-aviso-error" role="alert">{estado.error}</p>}
    </form>
  );
}
