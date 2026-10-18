'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Logo o portada con vista previa y botones Cambiar / Quitar.
 * Lo elegido se ve al instante; se aplica al tocar Guardar del formulario.
 * Envía `name` (el archivo nuevo) y `quitarName` = 'on' si hay que borrar la actual.
 */
export default function CampoImagen({
  titulo,
  ayuda,
  name,
  quitarName,
  actual,
  forma = 'logo',
  onCambio,
}: {
  titulo: string;
  ayuda?: string;
  name: string;
  quitarName: string;
  actual: string | null;
  forma?: 'logo' | 'cuadrada';
  /** Avisa la imagen que se va a ver (para vistas previas de afuera) */
  onCambio?: (url: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [nueva, setNueva] = useState<string | null>(null);
  const [quitar, setQuitar] = useState(false);

  // Después de guardar llega la imagen nueva desde el servidor: vuelve al estado normal
  useEffect(() => {
    setNueva(null);
    setQuitar(false);
    if (input.current) input.current.value = '';
  }, [actual]);

  const visible = quitar ? null : nueva ?? actual;
  useEffect(() => onCambio?.(visible), [visible, onCambio]);

  const deshacer = () => {
    setNueva(null);
    setQuitar(false);
    if (input.current) input.current.value = '';
  };

  return (
    <div className="ci">
      <span className="ci-tit">
        {titulo}
        {ayuda && <span className="ci-ayuda">{ayuda}</span>}
      </span>
      <div className="ci-fila">
        <button
          type="button"
          className={`ci-vista ${forma}${visible ? '' : ' vacia'}${quitar ? ' quitada' : ''}`}
          onClick={() => input.current?.click()}
          aria-label={visible ? `Cambiar ${titulo.toLowerCase()}` : `Subir ${titulo.toLowerCase()}`}
        >
          {quitar && actual ? <img src={actual} alt="" /> : visible ? <img src={visible} alt="" /> : <span aria-hidden>+</span>}
        </button>
        <div className="ci-acciones">
          <div className="row">
            <button type="button" className="btn ghost vt-chico" onClick={() => input.current?.click()}>
              {visible ? 'Cambiar' : 'Subir'}
            </button>
            {visible && (
              <button
                type="button"
                className="btn ghost vt-chico"
                onClick={() => {
                  if (input.current) input.current.value = '';
                  setNueva(null);
                  setQuitar(!!actual);
                }}
              >
                Quitar
              </button>
            )}
          </div>
          {(nueva || quitar) && (
            <p className="ci-estado" role="status">
              {quitar ? 'Se quita al guardar.' : 'Imagen nueva: se aplica al guardar.'}{' '}
              <button type="button" onClick={deshacer}>
                Deshacer
              </button>
            </p>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        name={name}
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setNueva(URL.createObjectURL(f));
          setQuitar(false);
        }}
      />
      {quitar && <input type="hidden" name={quitarName} value="on" />}
    </div>
  );
}
