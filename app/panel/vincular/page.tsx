import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { db, fechaAR, publicUrl } from '@/lib/server';
import { PROGRAMA_PATH } from '@/lib/tokensSubida';
import { desvincular } from './actions';
import FormVincular from './FormVincular';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Programa de subida · Fotos en vivo' };

export default async function Vincular({ searchParams }: { searchParams: Promise<{ codigo?: string }> }) {
  const f = await requireFotografo();
  const { codigo = '' } = await searchParams;
  const { data } = await db()
    .from('gv_upload_tokens')
    .select('id,equipo,creado_en,ultimo_uso')
    .eq('fotografo_id', f.id)
    .is('revocado_en', null)
    .order('creado_en', { ascending: false });
  const equipos = data ?? [];

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <Link href="/panel" style={{ color: 'var(--muted)', fontSize: 13, textDecoration: 'none' }}>
            ← Mis eventos
          </Link>
          <h1 style={{ marginTop: 6 }}>Programa de subida</h1>
        </div>
        <a className="btn ghost" href={publicUrl(PROGRAMA_PATH)} download>
          Descargar para Windows
        </a>
      </div>

      {f.estado !== 'aprobado' ? (
        <section className="pn-aviso" role="status">
          <h3>Tu cuenta está en revisión</h3>
          <p>Cuando esté aprobada vas a poder vincular el programa y subir fotos desde la notebook.</p>
        </section>
      ) : (
        <div className="vn">
          <section className="pn-card">
            <h2>Vincular una notebook</h2>
            <p className="vn-bajada">
              Abrí el programa en la notebook: te muestra un código. Escribilo acá (o abrí el link que te ofrece) y
              confirmá. Se hace una sola vez por notebook.
            </p>
            <FormVincular codigo={codigo} />
          </section>

          <section className="pn-card">
            <h2>Notebooks vinculadas</h2>
            {equipos.length === 0 ? (
              <p className="vn-bajada">Todavía no vinculaste ninguna.</p>
            ) : (
              <ul className="vn-lista">
                {equipos.map((e) => (
                  <li key={e.id}>
                    <div>
                      <b>{e.equipo || 'Notebook sin nombre'}</b>
                      <span>
                        Vinculada el {fechaAR(e.creado_en)}
                        {e.ultimo_uso ? ` · último uso ${fechaAR(e.ultimo_uso)}` : ''}
                      </span>
                    </div>
                    <form action={desvincular}>
                      <input type="hidden" name="id" value={e.id} />
                      <button className="btn danger">Desvincular</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <p className="vn-nota">Si perdés o prestás una notebook, desvinculala: deja de poder subir al instante.</p>
          </section>
        </div>
      )}
    </main>
  );
}
