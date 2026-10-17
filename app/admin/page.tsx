import Link from 'next/link';
import { db, type EventRow } from '@/lib/server';
import { logout } from './actions';
import NewEventForm from './NewEventForm';
import { albumStatus } from '@/lib/album';

export const dynamic = 'force-dynamic';

export default async function AdminHome() {
  const sb = db();
  const { data } = await sb.from('gv_events').select('*').order('created_at', { ascending: false });
  const events = (data ?? []) as EventRow[];

  const counts = await Promise.all(
    events.map(async (e) => {
      const { count } = await sb.from('gv_photos').select('id', { count: 'exact', head: true }).eq('event_id', e.id);
      return count ?? 0;
    })
  );
  const prints = await Promise.all(
    events.map(async (e) => {
      const { count } = await sb
        .from('gv_print_orders')
        .select('id', { count: 'exact', head: true })
        .eq('event_id', e.id)
        .eq('status', 'pendiente');
      return count ?? 0;
    })
  );

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h2 style={{ marginBottom: 6 }}>Panel</h2>
          <h1>Galerías en vivo</h1>
        </div>
        <form action={logout}>
          <button className="btn ghost">Salir</button>
        </form>
      </div>

      <section className="pn-card" style={{ marginBottom: 28 }}>
        <h2>Nuevo evento</h2>
        <NewEventForm />
      </section>

      <h2>Eventos</h2>
      {events.length === 0 ? (
        <p style={{ color: 'var(--muted)' }}>Todavía no creaste ningún evento.</p>
      ) : (
        <div className="pn-grid">
          {events.map((e, i) => (
            <Link key={e.id} href={`/admin/${e.id}`} className="pn-card pn-ev">
              <b>{e.name}</b>
              {e.subtitle && <span style={{ color: 'var(--muted)', fontSize: 14 }}>{e.subtitle}</span>}
              <div className="pn-meta" style={{ marginTop: 8 }}>
                <span className={`pn-tag${e.active ? ' on' : ''}`}>{e.active ? 'Visible' : 'Oculta'}</span>
                <span>{counts[i]} fotos</span>
                {(() => {
                  const st = albumStatus(e);
                  if (st.estado === 'archivado') return <span className="pn-tag alb-archivado">Borrado</span>;
                  if (st.estado === 'vencido') return <span className="pn-tag alb-vencido">Vencido · se borra en {st.diasBorrado} d</span>;
                  return <span className={`pn-tag alb-${st.estado}`}>Vence en {st.dias} d</span>;
                })()}
                {prints[i] > 0 && <span className="pn-tag print">🖨 {prints[i]} {prints[i] === 1 ? 'pedido' : 'pedidos'} para imprimir</span>}
                <span>{new Date(e.created_at).toLocaleDateString('es-AR')}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
