'use client';

import { useActionState, useState } from 'react';
import { createEvent } from './actions';
import Difuminado from '@/components/evento/Difuminado';
import { SUAVIZADO_BASE } from '@/lib/suavizado';

const MODOS = [
  { id: 'libre', titulo: 'Descarga libre', texto: 'Los invitados ven y bajan las fotos gratis.' },
  { id: 'venta', titulo: 'Venta', texto: 'Ven las fotos con marca de agua y las compran con Mercado Pago.' },
  { id: 'ver', titulo: 'Solo ver', texto: 'Miran la galería, sin descargar.' },
] as const;

/** `desde`: qué panel lo muestra; en /panel el evento siempre es del fotógrafo conectado. */
export default function NewEventForm({ desde = 'admin' }: { desde?: 'admin' | 'panel' }) {
  const [state, action, pending] = useActionState(createEvent, null);
  const [modo, setModo] = useState<(typeof MODOS)[number]['id']>('libre');
  const [suavizado, setSuavizado] = useState(SUAVIZADO_BASE);
  return (
    <form action={action} className="f">
      <input type="hidden" name="desde" value={desde} />
      <div className="cols2">
        <label>
          Nombre del evento
          <input type="text" name="name" placeholder="Ana & Juan" required maxLength={80} />
        </label>
        <label>
          Subtítulo (fecha, lugar)
          <input type="text" name="subtitle" placeholder="16 de octubre · Estancia La Linda" maxLength={120} />
        </label>
      </div>
      <label>
        Mail de quien te contrató
        <input type="email" name="client_email" placeholder="ana@gmail.com" required autoComplete="off" maxLength={160} />
        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
          Le llegan los avisos cuando el álbum está por vencer, para que descargue las fotos o lo renueve.
        </span>
      </label>
      <fieldset className="vt" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 8 }}>¿Qué hacen los invitados con las fotos?</legend>
        <div className="vt-modos">
          {MODOS.map((m) => (
            <label key={m.id} className={`vt-modo${modo === m.id ? ' on' : ''}`}>
              <input type="radio" name="modo" value={m.id} checked={modo === m.id} onChange={() => setModo(m.id)} />
              <b>{m.titulo}</b>
              <span>{m.texto}</span>
            </label>
          ))}
        </div>
        {modo === 'venta' && (
          <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
            <Difuminado valor={suavizado} onChange={setSuavizado} />
            <p className="vt-nota">
              Arranca con tus precios de Mi estudio; en el evento los podés cambiar. Si lo elegís ahora, las fotos llegan directo con marca de agua.
            </p>
          </div>
        )}
      </fieldset>
      <div className="row">
        <label style={{ minWidth: 180 }}>
          Estilo
          <select name="theme" defaultValue="oscuro">
            <option value="oscuro">Oscuro</option>
            <option value="claro">Claro</option>
            <option value="celeste">Celeste</option>
          </select>
        </label>
        <button className="btn" disabled={pending} style={{ alignSelf: 'end' }}>
          {pending ? 'Creando…' : 'Crear evento'}
        </button>
      </div>
      {state?.error && <p className="err">{state.error}</p>}
    </form>
  );
}
