import Link from 'next/link';
import { db, type EventRow } from '@/lib/server';
import { albumStatus } from '@/lib/album';

/**
 * Tarjetas de eventos con fotos, vencimiento y pedidos pendientes.
 * La usan /admin (todos, con el nombre del fotógrafo) y /panel (solo los del fotógrafo).
 */
export default async function ListaEventos({
  events,
  hrefBase,
  fotografos,
}: {
  events: EventRow[];
  hrefBase: string;
  fotografos?: Map<string, string>;
}) {
  const sb = db();
  const [counts, prints] = await Promise.all([
    Promise.all(
      events.map(async (e) => {
        const { count } = await sb.from('gv_photos').select('id', { count: 'exact', head: true }).eq('event_id', e.id);
        return count ?? 0;
      })
    ),
    Promise.all(
      events.map(async (e) => {
        const { count } = await sb
          .from('gv_print_orders')
          .select('id', { count: 'exact', head: true })
          .eq('event_id', e.id)
          .eq('status', 'pendiente');
        return count ?? 0;
      })
    ),
  ]);

  return (
    <div className="pn-grid">
      {events.map((e, i) => {
        const st = albumStatus(e);
        const autor = fotografos && (e.fotografo_id ? fotografos.get(e.fotografo_id) : null);
        return (
          <Link key={e.id} href={`${hrefBase}/${e.id}`} className="pn-card pn-ev">
            <b>{e.name}</b>
            {e.subtitle && <span style={{ color: 'var(--muted)', fontSize: 14 }}>{e.subtitle}</span>}
            {fotografos && <span className="pn-autor">{autor || 'Sin fotógrafo'}</span>}
            <div className="pn-meta" style={{ marginTop: 8 }}>
              <span className={`pn-tag${e.active ? ' on' : ''}`}>{e.active ? 'Visible' : 'Oculta'}</span>
              <span>{counts[i]} fotos</span>
              {st.estado === 'archivado' ? (
                <span className="pn-tag alb-archivado">Borrado</span>
              ) : st.estado === 'vencido' ? (
                <span className="pn-tag alb-vencido">Vencido · se borra en {st.diasBorrado} d</span>
              ) : (
                <span className={`pn-tag alb-${st.estado}`}>Vence en {st.dias} d</span>
              )}
              {prints[i] > 0 && (
                <span className="pn-tag print">
                  {prints[i]} {prints[i] === 1 ? 'pedido' : 'pedidos'} para imprimir
                </span>
              )}
              <span>{new Date(e.created_at).toLocaleDateString('es-AR')}</span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
