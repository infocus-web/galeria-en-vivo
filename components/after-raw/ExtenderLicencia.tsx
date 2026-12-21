'use client';

import { useActionState } from 'react';
import { extenderLicencia, type EstadoCobro } from './acciones';

const dia = (x: string) => new Date(x).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/**
 * «Bonificar hasta»: After RAW gratis para una cuenta hasta la fecha que elige Pablo. Mercado Pago no deja mover
 * la fecha de cobro, así que si tiene una suscripción activa se cancela (no le cobra más).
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
        Bonificar hasta: <input type="date" name="fecha" defaultValue={valor} min={hoy} required />
      </label>
      {sub && <input type="hidden" name="cobros" value="cancelar" />}
      {sub && <p className="ar-cobros">Mercado Pago deja de cobrarle. Después de esa fecha, si quiere seguir, se suscribe de nuevo en afterraw.app.</p>}
      <button className="btn ghost" disabled={enviando}>
        {enviando ? 'Guardando…' : 'Bonificar'}
      </button>
      {!enviando && estado?.ok && <p className="ar-aviso-ok" role="status">✓ {estado.ok}</p>}
      {!enviando && estado?.error && <p className="ar-aviso-error" role="alert">{estado.error}</p>}
    </form>
  );
}
