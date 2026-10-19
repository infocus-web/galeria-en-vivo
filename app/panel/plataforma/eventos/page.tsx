import type { Metadata } from 'next';
import { db, type EventRow } from '@/lib/server';
import ListaEventos from '@/components/evento/ListaEventos';
import { soloAdmin } from '../admin';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Todos los eventos · Fotos en vivo' };

export default async function TodosLosEventos() {
  await soloAdmin();
  const sb = db();
  const [{ data }, { data: fots }] = await Promise.all([
    sb.from('gv_events').select('*').order('created_at', { ascending: false }),
    sb.from('fotografos').select('id,nombre'),
  ]);
  const events = (data ?? []) as EventRow[];
  const nombres = new Map((fots ?? []).map((f) => [f.id as string, f.nombre as string]));
  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Todos los eventos</h1>
          <p className="app-bajada">Los eventos de todos los fotógrafos de la plataforma ({events.length}).</p>
        </div>
      </div>
      {events.length === 0 ? (
        <p className="app-nada">Todavía no hay eventos.</p>
      ) : (
        <ListaEventos events={events} hrefBase="/panel/eventos" fotografos={nombres} />
      )}
    </main>
  );
}
