import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { db } from '@/lib/server';
import { estiloDe } from '@/lib/estilos';
import { baseDe, estudioPorSlug, inicioDe } from '../../datos';
import Barra from '../../Barra';
import '../../portfolio.css';
import '../../editorial.css';
import '../../afterraw.css';

export const revalidate = 300;

type Estilo = { id: string; nombre: string; autor: string; descripcion: string | null; fotos: number | null; eventos: number | null; usos: number };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const editor = estiloDe(slug)?.editor;
  if (!editor) return {};
  return {
    title: `Estilos de la comunidad · ${editor.nombre}`,
    description: `Estilos de edición que comparten los fotógrafos que usan ${editor.nombre}. Elegí uno y editá tus sesiones con ese estilo en Lightroom.`,
  };
}

/** Galería de estilos que comparten los suscriptores desde el plugin (tabla estilos). */
export default async function Estilos({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [e, base] = await Promise.all([estudioPorSlug(slug), baseDe(slug)]);
  const editor = estiloDe(slug)?.editor;
  if (!e || !editor?.venta) notFound();

  const { data, error } = await db()
    .from('estilos')
    .select('id, nombre, autor, descripcion, fotos, eventos, usos')
    .eq('publicado', true)
    .order('actualizado', { ascending: false })
    .limit(200);
  if (error) console.error('estilos', error.message);
  const estilos = (data ?? []) as Estilo[];
  const n = (x: number | null) => (x ?? 0).toLocaleString('es-AR');

  return (
    <div className="pf" data-theme="oscuro" data-estilo="editorial" data-marca="afterraw">
      <Barra>
        <a href={`${base}/editor`} className="pf-logo pf-ar-logo">
          <img src="/after-raw/simbolo-96.png" alt="" width={32} height={32} />
          After RAW
        </a>
        <nav aria-label="Secciones">
          <a href={`${base}/editor`}>{editor.nombre}</a>
          <a href={base ? `${base}/editor/comunidad` : '/comunidad'}>Comunidad</a>
          <a href={`${base}/editor#precio`}>Probar gratis</a>
        </nav>
      </Barra>

      <section className="pf-sec pf-estilos">
        <div className="pf-sec-cab">
          <p className="pf-kicker">{editor.nombre}</p>
          <h2>Estilos de la comunidad</h2>
          <p className="pf-bajada">
            Cada fotógrafo que usa {editor.nombre} le enseña su forma de editar. Acá la comparte para que cualquier suscriptor edite sus
            sesiones con ese estilo, gratis.
          </p>
        </div>

        {estilos.length ? (
          <div className="pf-estilos-lista">
            {estilos.map((s) => (
              <article key={s.id} className="pf-estilo">
                <h3>{s.nombre}</h3>
                <p className="pf-estilo-autor">de {s.autor}</p>
                {s.descripcion && <p>{s.descripcion}</p>}
                <p className="pf-estilo-datos">
                  Aprendido de {n(s.fotos)} fotos{s.eventos ? ` de ${n(s.eventos)} ${s.eventos === 1 ? 'evento' : 'eventos'}` : ''}
                </p>
                {/* Un estilo no se descarga: es el modelo de quien lo comparte y queda en el servidor; se elige dentro del
                    plugin. El botón dice cómo, con el nombre de este estilo (Pablo 2026-12-13: "no hay donde darle clic"). */}
                <details className="pf-estilo-usar">
                  <summary className="pf-btn">Usar este estilo</summary>
                  <ol>
                    <li>En Lightroom: Archivo › Gestor de plugins › {editor.nombre}.</li>
                    <li>En «Estilo» elegí «Un estilo de la comunidad» y tocá «Elegir estilo…».</li>
                    <li>
                      Elegí <strong>«{s.nombre}»</strong> y corré «Todo en un clic». No hace falta descargar nada: el estilo se usa desde el
                      plugin.
                    </li>
                  </ol>
                  <p className="pf-estilo-datos">
                    ¿Todavía no tenés {editor.nombre}? <a href={`${base}/editor#precio`}>Probalo {editor.venta?.diasPrueba} días gratis</a>.
                  </p>
                </details>
              </article>
            ))}
          </div>
        ) : (
          <p className="pf-bajada pf-centro">Todavía nadie compartió su estilo. ¡El primero puede ser el tuyo!</p>
        )}

        <div className="pf-ed-pasos pf-estilos-como">
          <article className="pf-ed-paso">
            <span>Usar un estilo</span>
            <h3>Elegilo en Lightroom</h3>
            <p>Archivo › Gestor de plugins › {editor.nombre}. En «Estilo» elegí «Un estilo de la comunidad» y tocá «Elegir estilo…».</p>
          </article>
          <article className="pf-ed-paso">
            <span>Compartir el tuyo</span>
            <h3>Enseñale tu forma de editar</h3>
            <p>
              Usá «Aprender de este evento» con tus sesiones editadas. Cuando aprendió de 200 fotos o más, tocá «Compartir mi estilo…» en el
              mismo lugar. Se comparte cómo editás, nunca tus fotos.
            </p>
          </article>
        </div>

        <div className="pf-ctas pf-centro">
          <a href={`${base}/editor#precio`} className="pf-btn">
            Probar {editor.venta.diasPrueba} días gratis
          </a>
        </div>
      </section>

      <footer className="pf-pie">
        <span>
          © {new Date().getFullYear()} {e.nombre}
        </span>
        <a href={`${base}/editor`}>← Volver</a>
      </footer>
    </div>
  );
}
