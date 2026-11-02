import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import { datosInicio } from '@/lib/inicio';
import NewEventForm from '@/app/admin/NewEventForm';
import { TarjetaEvento } from '@/components/panel/InicioFotografo';
import { IrANuevo } from '@/components/panel/AccionesInicio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Eventos · Fotos en vivo' };

const FILTROS = [
  { id: 'todos', texto: 'Todos' },
  { id: 'activos', texto: 'Online' },
  { id: 'venta', texto: 'En venta' },
  { id: 'vencidos', texto: 'Vencidos' },
] as const;

export default async function Eventos({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const f = await requireFotografo();
  const { ver = 'todos' } = await searchParams;
  const { eventos, mpConectado } = await datosInicio(f);
  // Conectar Mercado Pago es obligatorio para crear eventos
  const aprobado = f.estado === 'aprobado' && mpConectado;

  const filtrados = eventos.filter((e) =>
    ver === 'activos'
      ? e.estado.estado === 'activo' || e.estado.estado === 'por_vencer'
      : ver === 'venta'
        ? e.modo === 'venta'
        : ver === 'vencidos'
          ? e.estado.estado === 'vencido' || e.estado.estado === 'archivado'
          : true
  );

  return (
    <main className="pn ini" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Eventos</h1>
          <p className="app-bajada">Cada evento es una galería en vivo con su QR, sus fotos y sus ventas.</p>
        </div>
        {aprobado && (
          <IrANuevo className="btn">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nuevo evento
          </IrANuevo>
        )}
      </div>

      <div className="ini-cuerpo">
        <section aria-label="Tus eventos">
          {eventos.length > 0 && (
            <nav className="app-filtros" aria-label="Filtrar eventos">
              {FILTROS.map((x) => (
                <a key={x.id} href={x.id === 'todos' ? '/panel/eventos' : `/panel/eventos?ver=${x.id}`} className={ver === x.id ? 'on' : ''} aria-current={ver === x.id ? 'true' : undefined}>
                  {x.texto}
                </a>
              ))}
            </nav>
          )}
          {eventos.length === 0 ? (
            <div className="ini-vacio">
              <div className="ini-vacio-fotos" aria-hidden>
                <span />
                <span />
                <span />
              </div>
              <h3>Todavía no tenés eventos</h3>
              <p>Creá el primero con el formulario: en segundos tenés la galería, el QR y la subida de fotos.</p>
            </div>
          ) : filtrados.length === 0 ? (
            <p className="app-nada">No hay eventos en este filtro.</p>
          ) : (
            <div className="ini-grilla">
              {filtrados.map((e) => (
                <TarjetaEvento key={e.id} e={e} href={`/panel/eventos/${e.id}`} />
              ))}
            </div>
          )}
        </section>
        {aprobado && (
          <aside className="ini-lado">
            <section className="ini-nuevo" id="nuevo-evento" aria-labelledby="nuevo-tit">
              <h2 id="nuevo-tit">Nuevo evento</h2>
              <NewEventForm desde="panel" />
            </section>
          </aside>
        )}
      </div>
    </main>
  );
}
