import { redirect } from 'next/navigation';
import { getClientEvents } from '@/lib/client';
import { publicUrl } from '@/lib/server';
import { albumStatus } from '@/lib/album';
import { clientLogout, elegirEventoCliente } from '../actions';

export const dynamic = 'force-dynamic';

function fecha(iso: string) {
  return new Date(iso).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Argentina/Buenos_Aires',
  });
}

/** Cliente con varios eventos (mismo usuario y clave): elige cuál ver. */
export default async function ClienteEventos() {
  const ses = await getClientEvents();
  if (!ses) redirect('/cliente');
  const { eventos, activo } = ses;
  if (eventos.length === 1) redirect('/cliente/fotos');
  const tema = eventos.find((e) => e.id === activo)?.theme ?? 'oscuro';

  return (
    <main className="pn cli" data-theme={tema}>
      <div className="pn-top">
        <div>
          <h2 style={{ marginBottom: 6 }}>Tus galerías</h2>
          <h1>Elegí qué evento ver</h1>
        </div>
        <form action={clientLogout}>
          <button className="btn ghost">Salir</button>
        </form>
      </div>
      <section className="cev-grid">
        {eventos.map((ev) => {
          const st = albumStatus(ev);
          const fin = st.estado === 'archivado';
          return (
            <form action={elegirEventoCliente} key={ev.id}>
              <input type="hidden" name="id" value={ev.id} />
              <button className={`cev${ev.id === activo ? ' on' : ''}`}>
                <span className="cev-img">
                  {ev.cover_path ? <img src={publicUrl(ev.cover_path)} alt="" loading="lazy" /> : <span>{ev.name}</span>}
                </span>
                <span className="cev-nom">{ev.name}</span>
                <span className="cev-fecha">
                  {fecha(ev.created_at)}
                  {fin ? ' · finalizado' : st.estado === 'vencido' ? ' · vencido' : ''}
                </span>
              </button>
            </form>
          );
        })}
      </section>
    </main>
  );
}
