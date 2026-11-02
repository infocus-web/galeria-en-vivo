'use client';

import { useState, useTransition } from 'react';
import { desconectarMP } from '../actions';

const AVISOS: Record<string, { ok: boolean; texto: string }> = {
  ok: { ok: true, texto: 'Listo: tu cuenta de Mercado Pago quedó conectada.' },
  error: { ok: false, texto: 'No se pudo conectar. Probá de nuevo; si sigue fallando, escribinos.' },
  'sin-config': { ok: false, texto: 'El cobro con Mercado Pago todavía no está habilitado en la plataforma.' },
};

export default function ConexionMP({ conectado, cuenta, desde, comision, aviso }: { conectado: boolean; cuenta: string | null; desde: string | null; comision: number; aviso: string | null }) {
  const [pending, start] = useTransition();
  const [seguro, setSeguro] = useState(false);
  const a = aviso ? AVISOS[aviso] : null;

  return (
    <div className="mp">
      <div className="mp-cab">
        <span className={`mp-punto${conectado ? ' on' : ''}`} aria-hidden />
        <div>
          <b>{conectado ? 'Mercado Pago conectado' : 'Conectá Mercado Pago para crear tus eventos'}</b>
          <span>
            {conectado
              ? `Cuenta ${cuenta}${desde ? ` · desde el ${new Date(desde).toLocaleDateString('es-AR')}` : ''}. Lo que vendas entra directo ahí.`
              : 'Es obligatorio, aunque no vendas fotos. Si vendés, los invitados pagan con tarjeta, débito o dinero en cuenta, y la plata entra directo en tu cuenta.'}
          </span>
        </div>
      </div>

      <p className="mp-comision">
        {comision > 0 ? (
          <>
            Comisión de la plataforma: <b>{comision}%</b> por venta, se descuenta sola en cada cobro.
          </>
        ) : (
          <>Sin comisión de la plataforma.</>
        )}
      </p>

      {a && (
        <p className={a.ok ? 'es-ok' : 'err'} role="status">
          {a.texto}
        </p>
      )}

      <div className="row">
        {!conectado && (
          <a className="btn" href="/api/mp/conectar">
            Conectar Mercado Pago
          </a>
        )}
        {conectado && !seguro && (
          <button type="button" className="btn ghost" onClick={() => setSeguro(true)}>
            Desconectar
          </button>
        )}
        {conectado && seguro && (
          <>
            <span className="mp-seguro">Tus eventos en venta no van a poder cobrar. ¿Seguro?</span>
            <button type="button" className="btn ghost" disabled={pending} onClick={() => start(() => desconectarMP())}>
              {pending ? 'Desconectando…' : 'Sí, desconectar'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setSeguro(false)}>
              Cancelar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
