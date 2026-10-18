'use client';

import { useActionState, useState } from 'react';
import { actualizarEstudio } from '../actions';
import type { Fotografo } from '@/lib/acceso';

export default function FormEstudio({ f, logoUrl }: { f: Fotografo; logoUrl: string | null }) {
  const [estado, accion, pending] = useActionState(actualizarEstudio, null);
  const [nombre, setNombre] = useState(f.nombre);
  const [color, setColor] = useState(f.color_marca || '#c9a86a');
  const [logo, setLogo] = useState<string | null>(logoUrl);
  const [quitar, setQuitar] = useState(false);

  return (
    <div className="es">
      <form action={accion} className="f">
        <div className="cols2">
          <label>
            Nombre del estudio
            <input type="text" name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={80} />
          </label>
          <label>
            Link propio (minúsculas, números y guiones)
            <input type="text" name="slug" defaultValue={f.slug} required maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" autoComplete="off" spellCheck={false} />
          </label>
        </div>
        <div className="cols2">
          <label>
            WhatsApp
            <input type="tel" name="whatsapp" defaultValue={f.whatsapp ?? ''} placeholder="11 5555-5555" autoComplete="tel" />
          </label>
          <label>
            Instagram o web
            <input
              type="text"
              name="instagram"
              defaultValue={f.instagram ? (/^https?:/.test(f.instagram) ? f.instagram : `@${f.instagram}`) : ''}
              placeholder="@estudioluz"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={200}
            />
          </label>
        </div>
        <label className="chk">
          <input type="checkbox" name="instagram_en_galeria" defaultChecked={f.instagram_en_galeria} /> Mostrar mi Instagram o web al pie de
          mis galerías
        </label>
        <div className="cols2">
          <label>
            Color de marca
            <span className="es-color">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Elegir color" />
              <input type="text" name="color_marca" value={color} onChange={(e) => setColor(e.target.value)} maxLength={7} spellCheck={false} />
            </span>
          </label>
        </div>
        <label>
          Logo (PNG con fondo transparente o SVG, hasta 2 MB)
          <input
            type="file"
            name="logo"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setLogo(URL.createObjectURL(file));
                setQuitar(false);
              }
            }}
          />
        </label>
        {logoUrl && (
          <label className="chk">
            <input type="checkbox" name="quitar_logo" checked={quitar} onChange={(e) => setQuitar(e.target.checked)} /> Quitar logo
          </label>
        )}
        <div className="row">
          <button className="btn" disabled={pending}>
            {pending ? 'Guardando…' : 'Guardar'}
          </button>
          {estado?.ok && !pending && <span className="es-ok">Guardado</span>}
          {estado?.error && (
            <span className="err" role="alert">
              {estado.error}
            </span>
          )}
        </div>
      </form>

      <aside className="es-prev" aria-label="Así se ve en la galería">
        <p className="es-prev-t">Así aparece al pie de cada galería</p>
        <div className="es-prev-box" data-theme="oscuro">
          <span className="g-credito" style={{ ['--marca' as string]: color }}>
            <span>Fotos de</span>
            {logo && !quitar ? <img src={logo} alt="" /> : <b>{nombre || 'Tu estudio'}</b>}
            <span className="g-credito-wa">WhatsApp</span>
          </span>
        </div>
      </aside>
    </div>
  );
}
