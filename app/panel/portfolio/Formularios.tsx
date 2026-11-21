'use client';

import { useActionState, useEffect, useRef, useTransition } from 'react';
import {
  borrarConsulta,
  borrarOpinion,
  borrarServicio,
  borrarTrabajo,
  cargarServiciosSugeridos,
  destacarTrabajo,
  guardarOpinion,
  guardarServicio,
  guardarTrabajo,
  marcarConsulta,
} from './actions';

type Cat = { id: string; nombre: string };

function Pie({ pending, estado, texto = 'Guardar' }: { pending: boolean; estado: { error?: string; ok?: boolean } | null; texto?: string }) {
  return (
    <div className="row">
      <button className="btn" disabled={pending}>
        {pending ? 'Guardando…' : texto}
      </button>
      {estado?.ok && !pending && <span className="es-ok">Guardado</span>}
      {estado?.error && (
        <span className="err" role="alert">
          {estado.error}
        </span>
      )}
    </div>
  );
}

/** Al crear uno nuevo, limpia el formulario cuando se guardó bien. */
function useLimpiar(estado: { ok?: boolean } | null, nuevo: boolean) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (nuevo && estado?.ok) ref.current?.reset();
  }, [estado, nuevo]);
  return ref;
}

function BotonBorrar({ accion, pregunta }: { accion: () => Promise<void>; pregunta: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn danger" disabled={pending} onClick={() => window.confirm(pregunta) && start(accion)}>
      {pending ? 'Borrando…' : 'Borrar'}
    </button>
  );
}

// ───────── Trabajos ─────────

type TrabajoForm = { id?: string; titulo?: string; categoria?: string; lugar?: string | null; fecha?: string | null; descripcion?: string | null };

export function FormTrabajo({ t, categorias }: { t?: TrabajoForm; categorias: Cat[] }) {
  const [estado, accion, pending] = useActionState(guardarTrabajo, null);
  const ref = useLimpiar(estado, !t?.id);
  return (
    <form ref={ref} action={accion} className="f">
      {t?.id && <input type="hidden" name="id" value={t.id} />}
      <div className="cols2">
        <label>
          Título *
          <input type="text" name="titulo" required maxLength={100} defaultValue={t?.titulo ?? ''} placeholder="15 de Belén" />
        </label>
        <label>
          Categoría
          <select name="categoria" defaultValue={t?.categoria ?? categorias[0].id}>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="cols2">
        <label>
          Lugar
          <input type="text" name="lugar" maxLength={120} defaultValue={t?.lugar ?? ''} placeholder="Salón Los Álamos, Pilar" />
        </label>
        <label>
          Fecha
          <input type="date" name="fecha" defaultValue={t?.fecha ?? ''} />
        </label>
      </div>
      <label>
        Contá la historia (opcional)
        <textarea name="descripcion" rows={3} maxLength={1500} defaultValue={t?.descripcion ?? ''} placeholder="Una fiesta al aire libre, con la luz del atardecer…" />
      </label>
      <Pie pending={pending} estado={estado} texto={t?.id ? 'Guardar cambios' : 'Crear trabajo'} />
    </form>
  );
}

export function AccionesTrabajo({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <div className="row">
      <button type="button" className="btn ghost" disabled={pending} onClick={() => start(() => destacarTrabajo(id))}>
        ↑ Primero
      </button>
      <BotonBorrar accion={() => borrarTrabajo(id)} pregunta="¿Borrar este trabajo? Las fotos quedan en tu portfolio, sueltas." />
    </div>
  );
}

// ───────── Servicios ─────────

type ServicioForm = { id?: string; titulo?: string; descripcion?: string | null; incluye?: string | null };

export function FormServicio({ s }: { s?: ServicioForm }) {
  const [estado, accion, pending] = useActionState(guardarServicio, null);
  const ref = useLimpiar(estado, !s?.id);
  return (
    <form ref={ref} action={accion} className="f">
      {s?.id && <input type="hidden" name="id" value={s.id} />}
      <label>
        Nombre del servicio *
        <input type="text" name="titulo" required maxLength={80} defaultValue={s?.titulo ?? ''} placeholder="Fiestas de 15" />
      </label>
      <label>
        Descripción corta
        <textarea name="descripcion" rows={2} maxLength={600} defaultValue={s?.descripcion ?? ''} />
      </label>
      <label>
        Qué incluye (una cosa por renglón)
        <textarea name="incluye" rows={4} maxLength={1200} defaultValue={s?.incluye ?? ''} placeholder={'Cobertura completa\nGalería en vivo con QR\nFotos editadas en HD'} />
      </label>
      <Pie pending={pending} estado={estado} texto={s?.id ? 'Guardar cambios' : 'Agregar servicio'} />
    </form>
  );
}

export function BorrarServicio({ id }: { id: string }) {
  return <BotonBorrar accion={() => borrarServicio(id)} pregunta="¿Borrar este servicio?" />;
}

export function CargarSugeridos() {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="btn" disabled={pending} onClick={() => start(() => cargarServiciosSugeridos())}>
      {pending ? 'Cargando…' : 'Cargar los 4 servicios sugeridos'}
    </button>
  );
}

// ───────── Opiniones ─────────

type OpinionForm = { id?: string; nombre?: string; evento?: string | null; texto?: string };

export function FormOpinion({ o }: { o?: OpinionForm }) {
  const [estado, accion, pending] = useActionState(guardarOpinion, null);
  const ref = useLimpiar(estado, !o?.id);
  return (
    <form ref={ref} action={accion} className="f">
      {o?.id && <input type="hidden" name="id" value={o.id} />}
      <div className="cols2">
        <label>
          Nombre del cliente *
          <input type="text" name="nombre" required maxLength={80} defaultValue={o?.nombre ?? ''} placeholder="Belén S." />
        </label>
        <label>
          Qué trabajo fue
          <input type="text" name="evento" maxLength={120} defaultValue={o?.evento ?? ''} placeholder="Fiesta de 15 años" />
        </label>
      </div>
      <label>
        Lo que dijo *
        <textarea name="texto" rows={3} required maxLength={800} defaultValue={o?.texto ?? ''} />
      </label>
      <Pie pending={pending} estado={estado} texto={o?.id ? 'Guardar cambios' : 'Agregar opinión'} />
    </form>
  );
}

export function BorrarOpinion({ id }: { id: string }) {
  return <BotonBorrar accion={() => borrarOpinion(id)} pregunta="¿Borrar esta opinión?" />;
}

// ───────── Consultas ─────────

export function AccionesConsulta({ id, leida }: { id: string; leida: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="row">
      <button type="button" className="btn ghost" disabled={pending} onClick={() => start(() => marcarConsulta(id, !leida))}>
        {leida ? 'Marcar como nueva' : 'Marcar como leída'}
      </button>
      <BotonBorrar accion={() => borrarConsulta(id)} pregunta="¿Borrar esta consulta?" />
    </div>
  );
}
