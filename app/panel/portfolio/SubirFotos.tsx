'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { subirFotoPortfolio } from './actions';

type Cat = { id: string; nombre: string };

/** Sube de a una foto (así no se pasa del límite de tamaño por envío) y muestra el avance. */
export default function SubirFotos({ categorias }: { categorias: Cat[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [categoria, setCategoria] = useState(categorias[0].id);
  const [avance, setAvance] = useState<{ hechas: number; total: number } | null>(null);
  const [errores, setErrores] = useState<string[]>([]);

  async function subir(files: FileList | null) {
    if (!files?.length) return;
    const lista = Array.from(files);
    setErrores([]);
    setAvance({ hechas: 0, total: lista.length });
    const errs: string[] = [];
    for (let i = 0; i < lista.length; i++) {
      const fd = new FormData();
      fd.set('foto', lista[i]);
      fd.set('categoria', categoria);
      try {
        const r = await subirFotoPortfolio(fd);
        if (r.error) errs.push(r.error);
      } catch {
        errs.push(`${lista[i].name}: se cortó la conexión.`);
      }
      setAvance({ hechas: i + 1, total: lista.length });
    }
    setErrores(errs);
    setAvance(null);
    if (input.current) input.current.value = '';
    router.refresh();
  }

  return (
    <div className="f">
      <label>
        Categoría
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} disabled={!!avance}>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </label>
      <label className={`pf-soltar${avance ? ' ocupado' : ''}`}>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={!!avance}
          onChange={(e) => subir(e.target.files)}
        />
        {avance ? (
          <>
            <b>
              Subiendo {avance.hechas} de {avance.total}…
            </b>
            <span className="pf-barra">
              <span style={{ width: `${(avance.hechas / avance.total) * 100}%` }} />
            </span>
          </>
        ) : (
          <>
            <b>Elegir fotos</b>
            <span>JPG de hasta 4 MB (exportá a 4000 px, calidad 75 %). Podés elegir varias.</span>
          </>
        )}
      </label>
      {errores.length > 0 && (
        <ul className="err" role="alert" style={{ margin: 0, paddingLeft: 18 }}>
          {errores.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
