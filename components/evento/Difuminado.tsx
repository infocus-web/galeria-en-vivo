'use client';

import type { CSSProperties } from 'react';
import { SUAVIZADO_BAJO, SUAVIZADO_MAX, SUAVIZADO_MIN } from '@/lib/suavizado';

/** Deslizador del difuminado de la muestra, con una foto de ejemplo que cambia al moverlo. */
export default function Difuminado({ valor, onChange, disabled }: { valor: number; onChange: (n: number) => void; disabled?: boolean }) {
  const bajo = valor <= SUAVIZADO_BAJO;
  return (
    <div className="vt-grupo vt-dif">
      <div className="vt-dif-foto" style={{ '--n': valor } as CSSProperties} aria-hidden>
        <img src="/mosaico/1.webp" alt="" width={600} height={800} />
        <span>TU ESTUDIO</span>
      </div>
      <div className="vt-dif-control">
        <label htmlFor="suavizado">
          <b>Difuminado de la muestra</b>
          <span>Así ven tus fotos los invitados antes de comprarlas.</span>
        </label>
        <input
          id="suavizado"
          type="range"
          name="suavizado"
          min={SUAVIZADO_MIN}
          max={SUAVIZADO_MAX}
          step={1}
          value={valor}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <div className="vt-dif-puntas">
          <span>Suave</span>
          <output htmlFor="suavizado">{valor}</output>
          <span>Fuerte</span>
        </div>
        {bajo && <p className="vt-dif-aviso">Poca protección: con una captura de pantalla se llevan una foto bastante nítida.</p>}
      </div>
    </div>
  );
}
