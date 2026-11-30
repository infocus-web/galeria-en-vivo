'use client';

import { useActionState, useState } from 'react';
import { updateEvent } from '@/app/admin/actions';
import type { EventRow } from '@/lib/server';
import CopyButton from './CopyButton';
import CampoImagen from './CampoImagen';

/** Clave fácil de dictar o tipear en el celular: sílabas sin letras confusas + dos números (ej. mora-tefi-47). */
function generarClave() {
  const cons = 'bcdfgjkmnprstvz';
  const voc = 'aeiou';
  const r = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const silaba = () => cons[r(cons.length)] + voc[r(voc.length)];
  return `${silaba()}${silaba()}-${silaba()}${silaba()}-${10 + r(90)}`;
}

export default function EventSettings({
  ev,
  admin,
  logoUrl,
  coverUrl,
  linkCliente,
}: {
  ev: EventRow;
  admin: boolean;
  logoUrl: string | null;
  coverUrl: string | null;
  /** Página donde el cliente entra con su usuario y clave */
  linkCliente: string;
}) {
  const [state, action, pending] = useActionState(updateEvent.bind(null, ev.id), null);
  const [clave, setClave] = useState('');

  return (
    <form action={action} className="f">
      <div className="cols2">
        <label>
          Nombre
          <input type="text" name="name" defaultValue={ev.name} required maxLength={80} />
        </label>
        <label>
          Subtítulo
          <input type="text" name="subtitle" defaultValue={ev.subtitle ?? ''} maxLength={120} />
        </label>
      </div>

      <div className="cols2">
        <label>
          Estilo
          <select name="theme" defaultValue={ev.theme}>
            <option value="oscuro">Oscuro</option>
            <option value="claro">Claro</option>
            <option value="celeste">Celeste</option>
          </select>
        </label>
        <label>
          Orden de las fotos en la galería
          <select name="sort_order" defaultValue={ev.sort_order ?? 'desc'}>
            <option value="desc">Más nuevas arriba (ideal durante el evento)</option>
            <option value="asc">De la primera a la última (por hora en que se sacó)</option>
            {ev.sort_order === 'manual' && <option value="manual">Orden manual (el que armaste con «Ordenar»)</option>}
          </select>
        </label>
      </div>

      <div className="cols2">
        <label>
          Usuario del cliente (para ocultar o borrar fotos)
          <input type="text" name="client_user" defaultValue={ev.client_user ?? ''} autoComplete="off" />
        </label>
        <label>
          Clave del cliente {ev.client_user ? '(dejala vacía para no cambiarla)' : ''}
          <span className="clave-gen">
            <input type="text" name="client_pass" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="off" spellCheck={false} />
            <button type="button" className="btn ghost" onClick={() => setClave(generarClave())}>
              Generar
            </button>
          </span>
        </label>
      </div>
      {clave && (
        <div className="clave-aviso">
          <span>
            Anotala o copiala, y tocá <b>Guardar</b> para activarla. Después queda cifrada y no se puede ver.
          </span>
          <span className="row">
            {/* Envía todo el formulario de Opciones, igual que el Guardar de abajo */}
            <button className="btn" disabled={pending}>
              {pending ? 'Guardando…' : 'Guardar'}
            </button>
            {state?.ok && !pending && <span className="es-ok">Guardada: ya puede entrar</span>}
            {state?.error && !pending && <span className="err">{state.error}</span>}
          </span>
        </div>
      )}
      {(ev.client_user || clave) && (
        <div className="acceso-cli">
          <span>
            Tu cliente entra en <a href={linkCliente} target="_blank" rel="noreferrer">{linkCliente.replace(/^https?:\/\//, '')}</a>
            {ev.client_user ? (
              <>
                {' '}con el usuario <b>{ev.client_user}</b> y su clave. Desde ahí la puede cambiar. Si tiene varios eventos, poneles a todos el mismo usuario y la misma clave: al entrar elige cuál ver.
              </>
            ) : (
              '. Guardá para activar el acceso.'
            )}
          </span>
          <div className="row">
            <CopyButton text={linkCliente} label="Copiar link" />
            <CopyButton
              text={`Hola! Para ver y elegir las fotos de «${ev.name}» entrá a ${linkCliente}
Usuario: ${ev.client_user || '(el que te pase)'}
Clave: ${clave || 'la que te pasé'}
Después podés cambiar la clave desde ahí.`}
              label="Copiar mensaje para el cliente"
            />
          </div>
        </div>
      )}

      <div className="cols2">
        <label>
          Mail del cliente (le llegan los avisos de vencimiento)
          <input type="email" name="client_email" defaultValue={ev.client_email ?? ''} autoComplete="off" required={!admin} />
        </label>
        {admin && (
        <div className="cols2">
          <label>
            Renovación por mes ($)
            <input type="number" name="price_month" min={1} defaultValue={ev.price_month ?? 5000} />
          </label>
          <label>
            Renovación por año ($)
            <input type="number" name="price_year" min={1} defaultValue={ev.price_year ?? 45000} />
          </label>
        </div>
        )}
      </div>

      <div className="cols2">
        <CampoImagen
          titulo="Portada"
          ayuda="imagen cuadrada, reemplaza al título en la galería"
          name="cover"
          quitarName="remove_cover"
          actual={coverUrl}
          forma="cuadrada"
        />
        <CampoImagen titulo="Logo del evento o cliente" ayuda="PNG o SVG" name="logo" quitarName="remove_logo" actual={logoUrl} />
      </div>

      <div style={{ display: 'grid', gap: 10, paddingTop: 4 }}>
        <label className="chk">
          <input type="checkbox" name="active" defaultChecked={ev.active} /> Galería visible para los invitados
        </label>
        <label className="chk">
          <input type="checkbox" name="allow_download" defaultChecked={ev.allow_download} /> Permitir descargar
        </label>
        <label className="chk">
          <input type="checkbox" name="allow_share" defaultChecked={ev.allow_share} /> Permitir compartir
        </label>
        <p style={{ fontSize: 12, color: 'var(--muted)' }}>
          Con descargar y compartir apagados, la galería queda en modo «solo ver». Los cambios llegan al instante a
          quien la tenga abierta.
        </p>
      </div>

      <div className="row">
        <button className="btn" disabled={pending}>
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {state?.ok && <span style={{ color: '#6fcf8f', fontSize: 13 }}>Guardado</span>}
        {state?.error && <span className="err">{state.error}</span>}
      </div>
    </form>
  );
}
