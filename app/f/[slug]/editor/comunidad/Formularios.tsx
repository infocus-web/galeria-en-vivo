'use client';

import { useActionState, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { comentar, entrarComunidad, prepararPublicacion, publicar, type Estado } from './acciones';

export function FormEntrar({ base, volver }: { base: string; volver: string }) {
  const [estado, accion, pending] = useActionState<Estado, FormData>(entrarComunidad, null);
  return (
    <form action={accion} className="pf-form pf-ed-form pf-cm-entrar">
      <p className="pf-cm-nota">Entrá con el mismo correo y contraseña que usás en Lightroom.</p>
      <label>
        Correo
        <input type="email" name="email" required autoComplete="email" />
      </label>
      <label>
        Contraseña
        <input type="password" name="password" required autoComplete="current-password" />
      </label>
      <input type="hidden" name="base" value={base} />
      <input type="hidden" name="volver" value={volver} />
      {estado?.error && <p className="pf-err">{estado.error}</p>}
      <button className="pf-btn" disabled={pending}>
        {pending ? 'Entrando…' : 'Entrar'}
      </button>
      <p className="pf-cm-nota">
        <a href={base ? `${base}/editor/clave` : '/clave'}>¿Te olvidaste la contraseña?</a>
      </p>
    </form>
  );
}

/** Achica la foto a 2400 px del lado largo y la pasa a JPEG (las fotos de cámara pesan mucho). */
async function aJpeg(archivo: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(archivo);
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    if (blob) return blob;
  } catch {
    /* sigue abajo */
  }
  if (archivo.type === 'image/jpeg') return archivo;
  throw new Error('No pude leer esa foto. Probá con un JPG.');
}

function Vista({ archivo, etiqueta }: { archivo: File | null; etiqueta: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!archivo) return setUrl(null);
    const u = URL.createObjectURL(archivo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [archivo]);
  return <div className="pf-cm-vista">{url ? <img src={url} alt={etiqueta} /> : <span>{etiqueta}</span>}</div>;
}

export function FormPublicar({ base, nombre }: { base: string; nombre: string }) {
  const [tipo, setTipo] = useState<'perfil' | 'antes_despues'>('perfil');
  const [antes, setAntes] = useState<File | null>(null);
  const [despues, setDespues] = useState<File | null>(null);
  const [perfil, setPerfil] = useState<File | null>(null);
  const [paso, setPaso] = useState('');
  const [error, setError] = useState('');
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [autor, setAutor] = useState(nombre);

  const conFotos = !!(antes && despues);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    if (tipo === 'perfil' && !perfil) return setError('Elegí el archivo del perfil (.afterraw).');
    if (tipo === 'perfil' && perfil && !/\.afterraw$/i.test(perfil.name)) return setError('El perfil tiene que ser un archivo .afterraw (se crea en Lightroom con «Exportar perfil…»).');
    if (tipo === 'antes_despues' && !conFotos) return setError('Elegí la foto del antes y la del después.');
    if ((antes && !despues) || (!antes && despues)) return setError('Si sumás fotos, poné las dos: antes y después.');
    try {
      setPaso('Preparando…');
      const prep = await prepararPublicacion({ fotos: conFotos, perfilBytes: tipo === 'perfil' && perfil ? perfil.size : null });
      if (prep.error || !prep.id || !prep.subidas) throw new Error(prep.error || 'No se pudo preparar la subida.');
      const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
      const subir = async (s: { bucket: string; path: string; token: string }, cuerpo: Blob, tipoMime: string) => {
        const { error } = await sb.storage.from(s.bucket).uploadToSignedUrl(s.path, s.token, cuerpo, { contentType: tipoMime });
        if (error) throw new Error('Se cortó la subida. Revisá tu conexión y probá de nuevo.');
      };
      if (conFotos && prep.subidas.antes && prep.subidas.despues) {
        setPaso('Subiendo las fotos…');
        const [a, d] = await Promise.all([aJpeg(antes!), aJpeg(despues!)]);
        await Promise.all([subir(prep.subidas.antes, a, 'image/jpeg'), subir(prep.subidas.despues, d, 'image/jpeg')]);
      }
      if (prep.subidas.perfil && perfil) {
        setPaso('Subiendo el perfil…');
        await subir(prep.subidas.perfil, perfil, 'application/octet-stream');
      }
      setPaso('Publicando…');
      const fd = new FormData();
      Object.entries({ id: prep.id, tipo, base, titulo, texto, autor }).forEach(([k, v]) => fd.set(k, v));
      const r = await publicar(null, fd);
      if (!r?.ir) throw new Error(r?.error || 'No se pudo publicar. Probá de nuevo.');
      window.location.assign(r.ir);
    } catch (err) {
      setPaso('');
      setError(err instanceof Error ? err.message : 'Algo salió mal. Probá de nuevo.');
    }
  }

  const ocupado = !!paso;

  return (
    <>
      <form onSubmit={enviar} className="pf-form pf-ed-form pf-cm-publicar">
        <fieldset className="pf-cm-tipo">
          <legend>¿Qué querés compartir?</legend>
          <label className={tipo === 'perfil' ? 'si' : ''}>
            <input type="radio" name="tipo-v" checked={tipo === 'perfil'} onChange={() => setTipo('perfil')} />
            <b>Un perfil</b>
            <span>Lo que aprendió After RAW de tu forma de editar, para que otros lo descarguen.</span>
          </label>
          <label className={tipo === 'antes_despues' ? 'si' : ''}>
            <input type="radio" name="tipo-v" checked={tipo === 'antes_despues'} onChange={() => setTipo('antes_despues')} />
            <b>Un antes y después</b>
            <span>Una foto como salió de la cámara y cómo quedó, con lo que quieras contar.</span>
          </label>
        </fieldset>

        <label>
          Título
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} required minLength={3} maxLength={90} placeholder={tipo === 'perfil' ? 'Ej.: Bodas cálidas, piel suave' : 'Ej.: Retrato a contraluz en la playa'} />
        </label>
        <label>
          {tipo === 'perfil' ? 'Contá cómo es el estilo' : 'Contá algo de la foto'} <small>(opcional)</small>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={3000} rows={5} placeholder={tipo === 'perfil' ? 'Para qué tipo de fotos sirve, con qué cámara lo entrenaste, qué tiene de especial…' : 'Qué ajustaste, qué hizo After RAW, qué tocaste a mano…'} />
        </label>

        {tipo === 'perfil' && (
          <label>
            Archivo del perfil (.afterraw)
            <input type="file" accept=".afterraw" onChange={(e) => setPerfil(e.target.files?.[0] ?? null)} />
            <small>En Lightroom: Archivo › Gestor de plugins › After RAW › «Exportar perfil…».</small>
          </label>
        )}

        <div className="pf-cm-fotos">
          <label>
            Antes {tipo === 'perfil' && <small>(opcional)</small>}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setAntes(e.target.files?.[0] ?? null)} />
            <Vista archivo={antes} etiqueta="Antes" />
          </label>
          <label>
            Después {tipo === 'perfil' && <small>(opcional)</small>}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setDespues(e.target.files?.[0] ?? null)} />
            <Vista archivo={despues} etiqueta="Después" />
          </label>
        </div>
        <p className="pf-cm-nota">Exportá las fotos en JPG desde Lightroom. Subí solo fotos tuyas y con permiso de quien aparece.</p>

        <label>
          Tu nombre en la comunidad
          <input value={autor} onChange={(e) => setAutor(e.target.value)} required minLength={2} maxLength={60} />
        </label>

        {error && <p className="pf-err">{error}</p>}
        <button className="pf-btn" disabled={ocupado}>
          {ocupado ? paso : 'Publicar'}
        </button>
        <p className="pf-cm-nota">Lo revisamos antes de que aparezca en la comunidad. Te avisamos por email cuando esté.</p>
      </form>
    </>
  );
}

export function FormComentar({ id }: { id: string }) {
  const [estado, accion, pending] = useActionState<Estado, FormData>(comentar, null);
  if (estado?.ok) return <p className="pf-ed-aviso">{estado.ok}</p>;
  return (
    <form action={accion} className="pf-form pf-ed-form pf-cm-comentar">
      <label>
        Tu comentario
        <textarea name="texto" required minLength={2} maxLength={1500} rows={3} />
      </label>
      <input type="hidden" name="id" value={id} />
      {estado?.error && <p className="pf-err">{estado.error}</p>}
      <button className="pf-btn" disabled={pending}>
        {pending ? 'Enviando…' : 'Comentar'}
      </button>
    </form>
  );
}
