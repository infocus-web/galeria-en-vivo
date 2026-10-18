import Link from 'next/link';
import { db, type EventRow } from '@/lib/server';
import { logout } from './actions';
import NewEventForm from './NewEventForm';
import ListaEventos from '@/components/evento/ListaEventos';
import DriveAdmin from '@/components/admin/DriveAdmin';
import { estadoDrive } from '@/lib/drive';
import { hdPendientesDeMover } from '@/lib/hd';

export const dynamic = 'force-dynamic';

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ drive?: string }> }) {
  const sb = db();
  const [{ drive: aviso }, drive, pendientesHD] = await Promise.all([searchParams, estadoDrive(), hdPendientesDeMover()]);
  const [{ data }, { data: fots }, { count: pendientes }] = await Promise.all([
    sb.from('gv_events').select('*').order('created_at', { ascending: false }),
    sb.from('fotografos').select('id,nombre'),
    sb.from('fotografos').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
  ]);
  const events = (data ?? []) as EventRow[];
  const nombres = new Map((fots ?? []).map((f) => [f.id as string, f.nombre as string]));

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Panel</h1>
        </div>
        <div className="row">
          <Link className="btn ghost" href="/admin/fotografos">
            Fotógrafos
            {!!pendientes && <span className="pn-badge">{pendientes}</span>}
          </Link>
          <form action={logout}>
            <button className="btn ghost">Salir</button>
          </form>
        </div>
      </div>

      <section className="pn-card" style={{ marginBottom: 18 }}>
        <h2>Fotos HD en Google Drive</h2>
        <DriveAdmin conectado={drive.conectado} cuenta={drive.conectado ? drive.cuenta : null} pendientes={pendientesHD} aviso={aviso ?? null} />
      </section>

      <section className="pn-card" style={{ marginBottom: 28 }}>
        <h2>Nuevo evento</h2>
        <NewEventForm />
      </section>

      <h2>Eventos</h2>
      {events.length === 0 ? (
        <p style={{ color: 'var(--muted)' }}>Todavía no creaste ningún evento.</p>
      ) : (
        <ListaEventos events={events} hrefBase="/admin" fotografos={nombres} />
      )}
    </main>
  );
}
