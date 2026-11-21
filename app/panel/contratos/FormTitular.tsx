'use client';

import { useActionState, useState } from 'react';
import { guardarTitular } from './actions';

type Extra = { titular: string | null; dni: string | null; domicilio: string | null; jurisdiccion: string | null };

export default function FormTitular({ extra, abierto }: { extra: Extra; abierto: boolean }) {
  const [estado, accion, pending] = useActionState(guardarTitular, null);
  const [editar, setEditar] = useState(abierto);

  if (!editar)
    return (
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <p style={{ margin: 0 }}>
          <b>{extra.titular}</b>
          {extra.dni && ` · DNI ${extra.dni}`}
          {extra.jurisdiccion && ` · Tribunales de ${extra.jurisdiccion}`}
        </p>
        <button type="button" className="btn ghost" onClick={() => setEditar(true)}>
          Cambiar
        </button>
      </div>
    );

  return (
    <form action={accion} className="f">
      <p className="app-bajada" style={{ margin: 0 }}>
        Se completan solos en cada contrato nuevo. Los contratos ya hechos no cambian.
      </p>
      <div className="cols2">
        <label>
          Nombre y apellido de quien firma
          <input type="text" name="titular" defaultValue={extra.titular ?? ''} required maxLength={120} placeholder="Pablo Alderete" />
        </label>
        <label>
          DNI
          <input type="text" name="dni" defaultValue={extra.dni ?? ''} maxLength={20} inputMode="numeric" placeholder="00.000.000" />
        </label>
      </div>
      <div className="cols2">
        <label>
          Domicilio
          <input type="text" name="domicilio" defaultValue={extra.domicilio ?? ''} maxLength={200} placeholder="Calle 123, Ciudad, Provincia" />
        </label>
        <label>
          Tribunales de (ciudad o departamento judicial)
          <input type="text" name="jurisdiccion" defaultValue={extra.jurisdiccion ?? ''} maxLength={120} placeholder="Lomas de Zamora" />
        </label>
      </div>
      <div className="row">
        <button className="btn" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {!abierto && (
          <button type="button" className="btn ghost" onClick={() => setEditar(false)}>
            Cancelar
          </button>
        )}
        {estado?.ok && !pending && <span className="es-ok">Guardado</span>}
        {estado?.error && (
          <span className="err" role="alert">
            {estado.error}
          </span>
        )}
      </div>
    </form>
  );
}
