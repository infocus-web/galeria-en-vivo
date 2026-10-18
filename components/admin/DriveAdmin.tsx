'use client';

import { useActionState } from 'react';
import { desconectarDriveAccion, moverHDAccion } from '@/app/admin/actions';

const AVISOS: Record<string, { ok: boolean; texto: string }> = {
  ok: { ok: true, texto: 'Listo: Google Drive quedó conectado. Las fotos HD nuevas se guardan ahí.' },
  error: { ok: false, texto: 'No se pudo conectar Google Drive. Probá de nuevo.' },
  'sin-config': { ok: false, texto: 'Faltan las credenciales de Google en Vercel (GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET).' },
};

/** Conexión del Google Drive donde se guardan las fotos HD de los eventos en venta. */
export default function DriveAdmin({ conectado, cuenta, pendientes, aviso }: { conectado: boolean; cuenta: string | null; pendientes: number; aviso: string | null }) {
  const [mov, mover, moviendo] = useActionState(moverHDAccion, null);
  const quedan = mov && mov.quedan >= 0 ? mov.quedan : pendientes;
  const a = aviso ? AVISOS[aviso] : null;

  return (
    <div className="mp">
      <div className="mp-cab">
        <span className={`mp-punto${conectado ? ' on' : ''}`} aria-hidden />
        <div>
          <b>{conectado ? `Google Drive conectado · ${cuenta}` : 'Conectá tu Google Drive'}</b>
          <span>
            Las fotos HD de los eventos en venta se guardan en tu Drive, en la carpeta «Fotos en vivo», una subcarpeta por evento. La app
            solo ve los archivos que ella misma crea.
          </span>
        </div>
      </div>
      {a && (
        <p className={a.ok ? 'es-ok' : 'err'} role="status">
          {a.texto}
        </p>
      )}
      <div className="row">
        {!conectado ? (
          <a className="btn" href="/api/drive/conectar">
            Conectar Google Drive
          </a>
        ) : (
          <form action={desconectarDriveAccion}>
            <button className="btn ghost">Desconectar</button>
          </form>
        )}
      </div>
      {conectado && quedan > 0 && (
        <form action={mover} className="drive-mover">
          <span>
            Hay <b>{quedan}</b> {quedan === 1 ? 'foto HD guardada' : 'fotos HD guardadas'} todavía en Supabase. Moverlas las copia a tu Drive y
            libera ese espacio (de a 25 por vez).
          </span>
          <button className="btn" disabled={moviendo}>
            {moviendo ? 'Moviendo…' : 'Mover a Drive'}
          </button>
        </form>
      )}
      {mov?.error && <p className="err">{mov.error}</p>}
      {mov && !mov.error && mov.quedan === 0 && <p className="es-ok">Listo: todas las fotos HD están en tu Drive.</p>}
    </div>
  );
}
