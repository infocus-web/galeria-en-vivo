import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/lib/server';
import { estiloDe } from '@/lib/estilos';
import { POST_FIELDS, fechaCorta, foto, miembroActual, rutaComunidad, type Post } from '@/lib/comunidad';
import { baseDe, estudioPorSlug } from '../../datos';
import Cabecera from './Cabecera';
import '../../portfolio.css';
import '../../editorial.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const editor = estiloDe(slug)?.editor;
  if (!editor) return {};
  return {
    title: `Comunidad · ${editor.nombre}`,
    description: `Perfiles para descargar y antes y después que comparten los fotógrafos que usan ${editor.nombre}.`,
  };
}

const FILTROS = [
  ['', 'Todo'],
  ['perfil', 'Perfiles'],
  ['antes_despues', 'Antes y después'],
] as const;

/** afterraw.app/comunidad: lo que comparten los suscriptores (solo lo aprobado). */
export default async function Comunidad({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tipo?: string }> }) {
  const [{ slug }, { tipo }] = await Promise.all([params, searchParams]);
  const [e, base, yo] = await Promise.all([estudioPorSlug(slug), baseDe(slug), miembroActual()]);
  const editor = estiloDe(slug)?.editor;
  if (!e || !editor?.venta) notFound();
  const c = rutaComunidad(base);

  const sb = db();
  let q = sb.from('comunidad_posts').select(POST_FIELDS).eq('estado', 'aprobado').order('creado', { ascending: false }).limit(120);
  if (tipo === 'perfil' || tipo === 'antes_despues') q = q.eq('tipo', tipo);
  const { data, error } = await q;
  if (error) console.error('comunidad', error.message);
  const posts = (data ?? []) as Post[];

  // Comentarios aprobados por publicación
  const ids = posts.map((p) => p.id);
  const coms = new Map<string, number>();
  if (ids.length) {
    const { data: cs } = await sb.from('comunidad_comentarios').select('post_id').eq('estado', 'aprobado').in('post_id', ids);
    for (const x of cs ?? []) coms.set(x.post_id, (coms.get(x.post_id) ?? 0) + 1);
  }
  // Lo mío que todavía espera aprobación
  const { data: mias } = yo
    ? await sb.from('comunidad_posts').select('id,titulo').eq('user_id', yo.id).eq('estado', 'pendiente').order('creado', { ascending: false })
    : { data: [] };

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial">
      <Cabecera base={base} nombre={yo?.nombre ?? ''} conectado={!!yo} />

      <section className="pf-sec pf-cm">
        <div className="pf-sec-cab">
          <p className="pf-kicker">{editor.nombre}</p>
          <h2>Comunidad</h2>
          <p className="pf-bajada">
            Perfiles para descargar y antes y después de fotógrafos que editan con {editor.nombre}. Mirá, inspirate y, si sos suscriptor, bajate
            el perfil que te guste y compartí el tuyo.
          </p>
        </div>

        <div className="pf-cm-barra">
          <nav className="pf-cm-filtros" aria-label="Filtrar">
            {FILTROS.map(([v, t]) => (
              <a key={v} href={v ? `${c}?tipo=${v}` : c} aria-current={(tipo ?? '') === v ? 'page' : undefined}>
                {t}
              </a>
            ))}
          </nav>
          <a href={`${c}/publicar`} className="pf-btn">
            Publicar
          </a>
        </div>

        {mias && mias.length > 0 && (
          <p className="pf-cm-espera">
            Tenés {mias.length === 1 ? 'una publicación' : `${mias.length} publicaciones`} esperando aprobación:{' '}
            {mias.map((m, i) => (
              <span key={m.id}>
                {i > 0 && ', '}
                <a href={`${c}/${m.id}`}>{m.titulo}</a>
              </span>
            ))}
            .
          </p>
        )}

        {posts.length ? (
          <div className="pf-cm-lista">
            {posts.map((p) => {
              const img = foto(p.despues_path);
              return (
                <a key={p.id} href={`${c}/${p.id}`} className="pf-cm-card">
                  <div className="pf-cm-img">
                    {img ? <img src={img} alt="" loading="lazy" /> : <span className="pf-cm-sinfoto">Perfil</span>}
                    <span className="pf-cm-tag">{p.tipo === 'perfil' ? 'Perfil para descargar' : 'Antes y después'}</span>
                  </div>
                  <div className="pf-cm-txt">
                    <h3>{p.titulo}</h3>
                    <p className="pf-cm-autor">
                      {p.autor} · {fechaCorta(p.creado)}
                    </p>
                    <p className="pf-cm-datos">
                      <span>♥ {p.megusta}</span>
                      <span>💬 {coms.get(p.id) ?? 0}</span>
                      {p.tipo === 'perfil' && p.perfil_fotos ? <span>Aprendido de {p.perfil_fotos.toLocaleString('es-AR')} fotos</span> : null}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        ) : (
          <p className="pf-bajada pf-centro">Todavía no hay nada acá. ¡Lo primero puede ser tuyo!</p>
        )}

        {!yo && (
          <div className="pf-ctas pf-centro">
            <a href={`${c}/entrar`} className="pf-btn pf-btn-2">
              Ya uso {editor.nombre}: entrar
            </a>
            <a href={base ? `${base}/editor#precio` : '/#precio'} className="pf-btn">
              Probar {editor.venta.diasPrueba} días gratis
            </a>
          </div>
        )}
      </section>

      <footer className="pf-pie">
        <span>
          © {new Date().getFullYear()} {e.nombre}
        </span>
        <a href={base ? `${base}/editor` : '/'}>← Volver a {editor.nombre}</a>
      </footer>
    </div>
  );
}
