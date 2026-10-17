'use client';

import { useState } from 'react';
import { zipSync } from 'fflate';
import { startRenewal } from '../actions';

const PARTE = 150; // fotos por ZIP, para que no se cuelgue el navegador

/** Botones de renovación (Mercado Pago). */
export function Renovar({ mes, anio }: { mes: string; anio: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pagar = async (plan: 'mes' | 'anio') => {
    setBusy(plan);
    setErr(null);
    const r = await startRenewal(plan);
    if (r.url) window.location.href = r.url;
    else {
      setErr(r.error);
      setBusy(null);
    }
  };
  return (
    <div className="alb-pay">
      <button className="cli-b on" onClick={() => pagar('mes')} disabled={!!busy}>
        {busy === 'mes' ? 'Abriendo Mercado Pago…' : `Renovar 1 mes · ${mes}`}
      </button>
      <button className="cli-b on" onClick={() => pagar('anio')} disabled={!!busy}>
        {busy === 'anio' ? 'Abriendo Mercado Pago…' : `Renovar 1 año · ${anio}`}
      </button>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

/** Descarga todas las fotos en uno o más ZIP armados en el navegador. */
export function DescargarTodo({ total, slug }: { total: number; slug: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const partes = Math.max(1, Math.ceil(total / PARTE));

  const bajar = async () => {
    setBusy(true);
    try {
      setMsg('Preparando la lista de fotos…');
      const r = await fetch('/api/cliente/fotos-todas', { cache: 'no-store' });
      if (!r.ok) throw new Error('No se pudo obtener la lista. Volvé a entrar.');
      const { photos } = (await r.json()) as { photos: { name: string; url: string }[] };
      if (!photos.length) throw new Error('No hay fotos para descargar.');
      const n = Math.ceil(photos.length / PARTE);
      let hechas = 0;
      for (let k = 0; k < n; k++) {
        const lote = photos.slice(k * PARTE, (k + 1) * PARTE);
        const files: Record<string, Uint8Array> = {};
        for (let i = 0; i < lote.length; i += 4) {
          await Promise.all(
            lote.slice(i, i + 4).map(async (p) => {
              for (let intento = 0; intento < 3; intento++) {
                try {
                  const res = await fetch(p.url);
                  if (!res.ok) throw new Error();
                  files[`${p.name}.jpg`] = new Uint8Array(await res.arrayBuffer());
                  break;
                } catch {
                  await new Promise((w) => setTimeout(w, 800));
                }
              }
              hechas++;
              setMsg(`Descargando ${hechas} de ${photos.length}${n > 1 ? ` · ZIP ${k + 1} de ${n}` : ''}…`);
            })
          );
        }
        const zip = zipSync(files, { level: 0 });
        const blob = new Blob([zip as BlobPart], { type: 'application/zip' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = n > 1 ? `${slug}-fotos-parte-${k + 1}-de-${n}.zip` : `${slug}-fotos.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      }
      setMsg(`¡Listo! Se descargaron ${photos.length} fotos${n > 1 ? ` en ${n} archivos ZIP` : ''}.`);
    } catch (e) {
      setMsg((e as Error).message || 'Falló la descarga. Probá de nuevo.');
    }
    setBusy(false);
  };

  return (
    <div className="alb-dl">
      <button className="cli-b" onClick={bajar} disabled={busy}>
        {busy ? 'Descargando…' : `Descargar todas las fotos (${total})`}
      </button>
      <span className="alb-note">
        {msg ??
          `Calidad web (2048 px).${partes > 1 ? ` Se bajan en ${partes} archivos ZIP.` : ''} Mejor desde una computadora.`}
      </span>
    </div>
  );
}
