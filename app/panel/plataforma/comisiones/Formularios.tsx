'use client';

import { startTransition, useActionState } from 'react';
import { guardarComisionFotografo, guardarPlanes } from './actions';

/** onSubmit en vez de action: así React no resetea los campos al guardar. */
const enviar = (accion: (d: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const datos = new FormData(e.currentTarget);
  startTransition(() => accion(datos));
};

export function FormPlanes({ gratis, pro }: { gratis: number; pro: number }) {
  const [estado, accion, pending] = useActionState(guardarPlanes, null);
  return (
    <form className="f cm-planes" onSubmit={enviar(accion)}>
      <label>
        Plan Gratis
        <span className="cm-pct">
          <input type="text" inputMode="decimal" name="gratis" defaultValue={String(gratis)} aria-label="Comisión del plan Gratis" />%
        </span>
      </label>
      <label>
        Plan Pro
        <span className="cm-pct">
          <input type="text" inputMode="decimal" name="pro" defaultValue={String(pro)} aria-label="Comisión del plan Pro" />%
        </span>
      </label>
      <div className="row cm-acc">
        <button className="btn" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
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

export function FormEspecial({ id, actual, delPlan }: { id: string; actual: number | null; delPlan: number }) {
  const [estado, accion, pending] = useActionState(guardarComisionFotografo, null);
  return (
    <form className="cm-esp" onSubmit={enviar(accion)}>
      <input type="hidden" name="id" value={id} />
      <span className="cm-pct">
        <input
          type="text"
          inputMode="decimal"
          name="pct"
          defaultValue={actual === null ? '' : String(actual)}
          placeholder={String(delPlan)}
          aria-label="Comisión especial (vacío = la del plan)"
        />
        %
      </span>
      <button className="btn ghost" disabled={pending}>
        {pending ? '…' : 'Guardar'}
      </button>
      {estado?.ok && !pending && <span className="es-ok">Listo</span>}
      {estado?.error && (
        <span className="err" role="alert">
          {estado.error}
        </span>
      )}
    </form>
  );
}
