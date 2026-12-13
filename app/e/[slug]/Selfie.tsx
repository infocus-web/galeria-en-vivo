'use client';

import { useRef, useState } from 'react';

type Paso = 'cerrado' | 'explica' | 'preparando' | 'buscando' | 'sin-cara' | 'sin-fotos' | 'error';

/**
 * «Encontrá tus fotos con una selfie»: la selfie se analiza en el celular (nunca se sube ni se guarda)
 * y al servidor solo va la huella numérica de la cara. Devuelve los ids de las fotos donde aparece.
 */
export default function BuscarSelfie({ slug, onEncontradas }: { slug: string; onEncontradas: (ids: string[]) => void }) {
  const [paso, setPaso] = useState<Paso>('cerrado');
  const input = useRef<HTMLInputElement>(null);

  const elegir = () => {
    // Se empieza a bajar el modelo mientras la persona se saca la selfie
    import('@/lib/carasNavegador').then((m) => m.prepararCaras()).catch(() => {});
    input.current?.click();
  };

  const analizar = async (archivo: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!archivo) return;
    try {
      setPaso('preparando');
      const { prepararCaras, huellaDeSelfie } = await import('@/lib/carasNavegador');
      await prepararCaras();
      setPaso('buscando');
      const huella = await huellaDeSelfie(archivo);
      if (!huella) return setPaso('sin-cara');
      const r = await fetch(`/api/e/${encodeURIComponent(slug)}/caras`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ huella }),
      });
      if (!r.ok) throw new Error();
      const { ids } = (await r.json()) as { ids: string[] };
      if (!ids.length) return setPaso('sin-fotos');
      setPaso('cerrado');
      onEncontradas(ids);
    } catch {
      setPaso('error');
    }
  };

  const ocupado = paso === 'preparando' || paso === 'buscando';
  const mensaje: Partial<Record<Paso, string>> = {
    preparando: 'Preparando… (la primera vez tarda unos segundos)',
    buscando: 'Buscando tus fotos…',
    'sin-cara': 'No encontramos una cara en la selfie. Probá de frente, con buena luz y sin anteojos de sol.',
    'sin-fotos': 'Todavía no encontramos fotos tuyas. Las fotos se van analizando a medida que se suben: probá de nuevo en un rato.',
    error: 'No se pudo buscar. Revisá la conexión y probá de nuevo.',
  };

  return (
    <>
      <button type="button" className="sf-boton" onClick={() => setPaso('explica')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
          <circle cx="12" cy="10" r="3" />
          <path d="M7.5 17a5 5 0 0 1 9 0" />
        </svg>
        Encontrá tus fotos con una selfie
      </button>
      <input ref={input} type="file" accept="image/*" capture="user" hidden onChange={(e) => analizar(e.target.files?.[0])} />

      {paso !== 'cerrado' && (
        <div className="sf-fondo" onClick={() => !ocupado && setPaso('cerrado')}>
          <div className="sf-caja" role="dialog" aria-modal="true" aria-label="Buscar mis fotos" onClick={(e) => e.stopPropagation()}>
            <h2 className="sf-titulo">Encontrá tus fotos</h2>
            {paso === 'explica' ? (
              <p className="sf-texto">
                Sacate una selfie y te mostramos solo las fotos donde aparecés. La selfie se analiza en tu celular: <b>no se sube ni se
                guarda</b>.
              </p>
            ) : (
              <p className="sf-texto" aria-live="polite">
                {ocupado && <span className="sf-girando" aria-hidden />}
                {mensaje[paso]}
              </p>
            )}
            {!ocupado && (
              <div className="sf-acciones">
                <button type="button" className="sf-principal" onClick={elegir}>
                  {paso === 'explica' ? 'Sacar selfie' : 'Probar otra vez'}
                </button>
                <button type="button" className="sf-cancelar" onClick={() => setPaso('cerrado')}>
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
