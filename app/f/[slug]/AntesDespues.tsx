'use client';

import { useState } from 'react';

/** Comparador antes / después: se arrastra la línea (o se usa el teclado, es un control deslizante). */
export default function AntesDespues({ antes, despues, titulo }: { antes: string; despues: string; titulo?: string }) {
  const [x, setX] = useState(50);
  return (
    <figure style={{ margin: 0 }}>
      <div className="pf-ad" style={{ '--x': `${x}%` } as React.CSSProperties}>
        <img src={despues} alt={titulo ? `${titulo}, después` : 'Después'} loading="lazy" />
        <img className="pf-ad-antes" src={antes} alt={titulo ? `${titulo}, antes` : 'Antes'} loading="lazy" />
        <span className="pf-ad-linea" aria-hidden />
        <span className="pf-ad-et a">Antes</span>
        <span className="pf-ad-et d">Después</span>
        <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Comparar antes y después" />
      </div>
      {titulo && <figcaption className="pf-ad-titulo">{titulo}</figcaption>}
    </figure>
  );
}
