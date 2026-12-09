import 'server-only';
import { db } from '@/lib/server';
import { POST_FIELDS, fechaCorta, foto, tamano, type Comentario, type Post } from '@/lib/comunidad';
import { moderarComentario, moderarPost } from '@/app/f/[slug]/editor/comunidad/acciones';

/** Cuántas cosas de la comunidad esperan aprobación (para el menú del admin). */
export async function pendientesComunidad() {
  const sb = db();
  const [a, b] = await Promise.all([
    sb.from('comunidad_posts').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
    sb.from('comunidad_comentarios').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
  ]);
  return (a.count ?? 0) + (b.count ?? 0);
}

function Botones({ accion, id, estado }: { accion: (f: FormData) => Promise<void>; id: string | number; estado: string }) {
  return (
    <form action={accion} className="cm-acciones">
      <input type="hidden" name="id" value={id} />
      {estado !== 'aprobado' && (
        <button className="btn" name="accion" value="aprobado">
          Aprobar
        </button>
      )}
      {estado !== 'rechazado' && (
        <button className="btn ghost" name="accion" value="rechazado">
          {estado === 'aprobado' ? 'Ocultar' : 'Rechazar'}
        </button>
      )}
      <button className="btn ghost ar-borrar" name="accion" value="borrar">
        Borrar
      </button>
    </form>
  );
}

/** Moderación de la comunidad: lo pendiente arriba, lo ya publicado abajo. */
export default async function ComunidadAdmin() {
  const sb = db();
  const [{ data: ps }, { data: cs }, { data: pub }] = await Promise.all([
    sb.from('comunidad_posts').select(POST_FIELDS).eq('estado', 'pendiente').order('creado'),
    sb.from('comunidad_comentarios').select('id,post_id,user_id,autor,texto,estado,creado').eq('estado', 'pendiente').order('creado'),
    sb.from('comunidad_posts').select(POST_FIELDS).neq('estado', 'pendiente').order('creado', { ascending: false }).limit(30),
  ]);
  const pendientes = (ps ?? []) as Post[];
  const comentarios = (cs ?? []) as Comentario[];
  const publicados = (pub ?? []) as Post[];
  const titulos = new Map<string, string>();
  if (comentarios.length) {
    const { data } = await sb.from('comunidad_posts').select('id,titulo').in('id', [...new Set(comentarios.map((c) => c.post_id))]);
    for (const x of data ?? []) titulos.set(x.id, x.titulo);
  }
  const ver = (id: string) => `/comunidad/${id}`;

  const fila = (p: Post) => (
    <li key={p.id}>
      {p.despues_path && <img className="ar-cm-mini" src={foto(p.despues_path)!} alt="" />}
      <div className="cm-quien">
        <b>
          <a href={ver(p.id)} target="_blank">
            {p.titulo}
          </a>
        </b>
        <span>
          {p.tipo === 'perfil' ? `Perfil${p.perfil_fotos ? ` de ${p.perfil_fotos} fotos` : ''}${p.perfil_bytes ? ` · ${tamano(p.perfil_bytes)}` : ''}` : 'Antes y después'} · de {p.autor} ·{' '}
          {fechaCorta(p.creado)}
          {p.estado === 'aprobado' && ` · ♥ ${p.megusta} · ${p.descargas} descargas`}
          {p.estado === 'rechazado' && <em className="cm-tag">Oculta</em>}
        </span>
        {p.texto && <p className="ar-sugerencia">{p.texto}</p>}
      </div>
      <Botones accion={moderarPost} id={p.id} estado={p.estado} />
    </li>
  );

  return (
    <section id="comunidad" className="pn-card cm-sec">
      <h2>Comunidad</h2>
      <p className="cm-nota">
        Lo que publican los suscriptores en afterraw.app/comunidad. Nada se ve hasta que lo aprobás. Cuando aprobás una publicación, a la persona
        le llega un email.
      </p>

      <h3>Publicaciones para aprobar</h3>
      {pendientes.length ? <ul className="cm-lista">{pendientes.map(fila)}</ul> : <p className="cm-nota">No hay nada esperando.</p>}

      <h3>Comentarios para aprobar</h3>
      {comentarios.length ? (
        <ul className="cm-lista">
          {comentarios.map((c) => (
            <li key={c.id}>
              <div className="cm-quien">
                <b>{c.autor}</b>
                <span>
                  en{' '}
                  <a href={ver(c.post_id)} target="_blank">
                    {titulos.get(c.post_id) ?? 'una publicación'}
                  </a>{' '}
                  · {fechaCorta(c.creado)}
                </span>
                <p className="ar-sugerencia">{c.texto}</p>
              </div>
              <Botones accion={moderarComentario} id={c.id} estado={c.estado} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="cm-nota">No hay comentarios esperando.</p>
      )}

      {publicados.length > 0 && (
        <>
          <h3>Ya revisadas</h3>
          <ul className="cm-lista">{publicados.map(fila)}</ul>
        </>
      )}
    </section>
  );
}
