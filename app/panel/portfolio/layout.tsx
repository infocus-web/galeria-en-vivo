import { requireFotografo } from '@/lib/acceso';
import { db, siteUrl } from '@/lib/server';
import { dominioDeSlug } from '@/lib/dominios';
import Pestanas from './Pestanas';
import '../contratos/contratos.css';
import './portfolio-panel.css';

export const dynamic = 'force-dynamic';

/** Marco del Portfolio: título, link y pestañas (Fotos · Trabajos · Servicios · Opiniones · Consultas). */
export default async function PortfolioLayout({ children }: { children: React.ReactNode }) {
  const f = await requireFotografo();
  const dominio = dominioDeSlug(f.slug);
  const link = dominio ? `https://${dominio}` : `${siteUrl()}/f/${f.slug}`;
  const { count } = await db().from('gv_consultas').select('id', { count: 'exact', head: true }).eq('fotografo_id', f.id).eq('leida', false);

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Portfolio</h1>
          <p className="app-bajada">
            Tu web de trabajos: <a href={link} target="_blank" rel="noopener" className="pf-dominio">{link.replace(/^https?:\/\//, '')}</a>
          </p>
        </div>
        <a href={link} target="_blank" rel="noopener" className="btn">
          Ver mi web
        </a>
      </div>
      <Pestanas consultas={count ?? 0} />
      {children}
    </main>
  );
}
