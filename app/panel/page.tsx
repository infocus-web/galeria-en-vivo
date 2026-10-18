import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { db, type EventRow } from '@/lib/server';
import { salir } from '../cuenta/actions';
import NewEventForm from '../admin/NewEventForm';
import ListaEventos from '@/components/evento/ListaEventos';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mis eventos · Fotos en vivo' };

export default async function Panel() {
  const f = await requireFotografo();
  const { data } = await db()
    .from('gv_events')
    .select('*')
    .eq('fotografo_id', f.id)
    .order('created_at', { ascending: false });
  const events = (data ?? []) as EventRow[];
  const aprobado = f.estado === 'aprobado';

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h2 style={{ marginBottom: 6 }}>Mis eventos</h2>
          <h1>{f.nombre}</h1>
        </div>
        <div className="row">
          <Link className="btn ghost" href="/panel/estudio">
            Mi estudio
          </Link>
          {aprobado && (
            <Link className="btn ghost" href="/panel/vincular">
              Programa de subida
            </Link>
          )}
          <form action={salir}>
            <button className="btn ghost">Salir</button>
          </form>
        </div>
      </div>

      {f.estado === 'pendiente' && (
        <section className="pn-aviso" role="status">
          <h3>Tu cuenta está en revisión</h3>
          <p>
            Revisamos cada cuenta antes de habilitarla. Cuando esté aprobada vas a poder crear eventos desde acá. Mientras
            tanto, completá <Link href="/panel/estudio">tu estudio</Link>: nombre, logo y WhatsApp aparecen en las galerías
            de tus invitados.
          </p>
        </section>
      )}
      {f.estado === 'suspendido' && (
        <section className="pn-aviso malo" role="status">
          <h3>Tu cuenta está suspendida</h3>
          <p>No podés crear ni editar eventos. Escribinos para resolverlo.</p>
        </section>
      )}

      {aprobado && (
        <section className="pn-card" style={{ marginBottom: 28 }}>
          <h2>Nuevo evento</h2>
          <NewEventForm desde="panel" />
        </section>
      )}

      {aprobado && <h2>Eventos</h2>}
      {aprobado && events.length === 0 && (
        <p style={{ color: 'var(--muted)' }}>
          Todavía no creaste eventos. Poné el nombre arriba y en el evento vas a tener el QR para los invitados y la subida
          de fotos.
        </p>
      )}
      {aprobado && events.length > 0 && <ListaEventos events={events} hrefBase="/panel/eventos" />}
    </main>
  );
}
