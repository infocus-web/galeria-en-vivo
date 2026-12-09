import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/lib/server';
import { adminPorCuenta } from '@/lib/acceso';
import { estiloDe } from '@/lib/estilos';
import { fechaCorta, foto, miembroActual, postVisible, rutaComunidad, tamano, type Comentario } from '@/lib/comunidad';
import { baseDe, estudioPorSlug } from '../../../datos';
import AntesDespues from '../../../AntesDespues';
import Cabecera from '../Cabecera';
import { FormComentar } from '../Formularios';
import { meGusta, moderarPost } from '../acciones';
import '../../../portfolio.css';
import '../../../editorial.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await postVisible(id, null);
  if (!p) return { robots: { index: false } };
  return { title: `${p.titulo} · Comunidad After RAW`, description: p.texto?.slice(0, 160) ?? `De ${p.autor}`, openGraph: p.despues_path ? { images: [foto(p.despues_path)!] } : undefined };
}

export default async function PostComunidad({ params, searchParams }: { params: Promise<{ slug: string; id: string }>; searchParams: Promise<{ enviado?: string }> }) {
  const [{ slug, id }, { enviado }] = await Promise.all([params, searchParams]);
  const editor = estiloDe(slug)?.editor;
  const [e, base, yo, admin] = await Promise.all([estudioPorSlug(slug), baseDe(slug), miembroActual(), adminPorCuenta()]);
  if (!e || !editor?.venta) notFound();
  const p = await postVisible(id, yo?.id ?? null, admin);
  if (!p) notFound();
  const c = rutaComunidad(base);

  const sb = db();
  const [{ data: cs }, { data: mio }] = await Promise.all([
    sb.from('comunidad_comentarios').select('id,post_id,user_id,autor,texto,estado,creado').eq('post_id', p.id).eq('estado', 'aprobado').order('creado'),
    yo ? sb.from('comunidad_megusta').select('post_id').eq('post_id', p.id).eq('user_id', yo.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const comentarios = (cs ?? []) as Comentario[];
  const antes = foto(p.antes_path);
  const despues = foto(p.despues_path);
  const aprobado = p.estado === 'aprobado';

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial">
      <Cabecera base={base} nombre={yo?.nombre ?? ''} conectado={!!yo} />
      <article className="pf-sec pf-cm pf-cm-post">
        <p className="pf-cm-volver">
          <a href={c}>← Comunidad</a>
        </p>
        {enviado && !aprobado && <p className="pf-ed-aviso">¡Listo! Lo revisamos y, cuando esté aprobado, aparece en la comunidad. Te avisamos por email.</p>}
        {!aprobado && !enviado && <p className="pf-cm-espera">{p.estado === 'pendiente' ? 'Esperando aprobación: todavía no la ve nadie más.' : 'Esta publicación fue rechazada.'}</p>}

        <header className="pf-cm-cab">
          <p className="pf-kicker">{p.tipo === 'perfil' ? 'Perfil para descargar' : 'Antes y después'}</p>
          <h1>{p.titulo}</h1>
          <p className="pf-cm-autor">
            de {p.autor} · {fechaCorta(p.creado)}
          </p>
        </header>

        {antes && despues && (
          <div className="pf-cm-ad">
            <AntesDespues antes={antes} despues={despues} />
          </div>
        )}

        {p.texto && <div className="pf-cm-texto">{p.texto}</div>}

        {p.tipo === 'perfil' && p.perfil_path && (
          <div className="pf-cm-descarga">
            <div>
              <h2>Usar este perfil</h2>
              <p>
                {p.perfil_fotos ? `Aprendido de ${p.perfil_fotos.toLocaleString('es-AR')} fotos. ` : ''}
                Descargalo y, en Lightroom, andá a Archivo › Gestor de plugins › {editor.nombre} › «Importar perfil…». Se suma a lo que ya
                aprendió tu {editor.nombre}.
              </p>
            </div>
            {yo?.vigente || admin ? (
              <a href={`${c}/${p.id}/perfil`} className="pf-btn" download>
                Descargar perfil {p.perfil_bytes ? `(${tamano(p.perfil_bytes)})` : ''}
              </a>
            ) : yo ? (
              <p className="pf-cm-nota">Para descargarlo necesitás {editor.nombre} activo.</p>
            ) : (
              <a href={`${c}/entrar?volver=${encodeURIComponent(`${c}/${p.id}`)}`} className="pf-btn">
                Entrar para descargar
              </a>
            )}
            {p.descargas > 0 && <p className="pf-cm-nota">Lo descargaron {p.descargas.toLocaleString('es-AR')} {p.descargas === 1 ? 'vez' : 'veces'}.</p>}
          </div>
        )}

        {aprobado && (
          <div className="pf-cm-acciones">
            {yo?.tieneLicencia ? (
              <form action={meGusta}>
                <input type="hidden" name="id" value={p.id} />
                {mio && <input type="hidden" name="quitar" value="1" />}
                <button className={`pf-cm-like${mio ? ' si' : ''}`} aria-pressed={!!mio}>
                  ♥ {p.megusta} {mio ? 'Te gusta' : 'Me gusta'}
                </button>
              </form>
            ) : (
              <span className="pf-cm-like">♥ {p.megusta}</span>
            )}
          </div>
        )}

        {admin && (
          <form action={moderarPost} className="pf-cm-admin">
            <input type="hidden" name="id" value={p.id} />
            <span>Admin:</span>
            {p.estado !== 'aprobado' && (
              <button name="accion" value="aprobado">
                Aprobar
              </button>
            )}
            {p.estado !== 'rechazado' && (
              <button name="accion" value="rechazado">
                Ocultar
              </button>
            )}
          </form>
        )}

        {aprobado && (
          <section className="pf-cm-comentarios">
            <h2>Comentarios{comentarios.length ? ` (${comentarios.length})` : ''}</h2>
            {comentarios.length ? (
              <ul>
                {comentarios.map((x) => (
                  <li key={x.id}>
                    <p className="pf-cm-autor">
                      {x.autor} · {fechaCorta(x.creado)}
                    </p>
                    <p>{x.texto}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pf-cm-nota">Todavía no hay comentarios.</p>
            )}
            {yo?.vigente ? (
              <FormComentar id={p.id} />
            ) : (
              <p className="pf-cm-nota">
                {yo ? `Para comentar necesitás ${editor.nombre} activo.` : <a href={`${c}/entrar?volver=${encodeURIComponent(`${c}/${p.id}`)}`}>Entrá para comentar</a>}
              </p>
            )}
          </section>
        )}
      </article>
    </div>
  );
}
