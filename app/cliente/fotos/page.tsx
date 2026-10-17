import { redirect } from 'next/navigation';
import { getClientEvent } from '@/lib/client';
import { fechaAR, getPhotos, getPrintOrders, printSizesOf, publicUrl, siteUrl, sizeSummary, type PhotoRow } from '@/lib/server';
import { clientLogout } from '../actions';
import ClientPhotos from './ClientPhotos';
import { DescargarTodo, Renovar } from './Album';
import { albumStatus, applyMpPayment, fechaLarga, pesos } from '@/lib/album';

export const dynamic = 'force-dynamic';

export default async function ClienteFotos({
  searchParams,
}: {
  searchParams: Promise<{ pago?: string; payment_id?: string; collection_id?: string }>;
}) {
  const sp = await searchParams;
  // Al volver de Mercado Pago confirmamos el pago enseguida (sin esperar el aviso automático)
  const payId = sp.payment_id || sp.collection_id;
  if (payId) await applyMpPayment(payId);
  let ev = await getClientEvent();
  if (!ev) redirect('/cliente');
  if (payId) ev = (await getClientEvent()) ?? ev;
  const st = albumStatus(ev);
  const mes = pesos(ev.price_month ?? 5000);
  const anio = pesos(ev.price_year ?? 45000);

  if (st.estado === 'archivado') {
    return (
      <main className="pn cli" data-theme={ev.theme}>
        <div className="pn-top">
          <div>
            <h2 style={{ marginBottom: 6 }}>Tu galería</h2>
            <h1>{ev.name}</h1>
          </div>
          <form action={clientLogout}>
            <button className="btn ghost">Salir</button>
          </form>
        </div>
        <section className="alb vencido">
          <h3>Este álbum finalizó</h3>
          <p>El período online terminó y las fotos ya no están guardadas en la web. Si necesitás algo, escribile al fotógrafo.</p>
        </section>
      </main>
    );
  }

  const all: PhotoRow[] = [];
  let before: string | undefined;
  for (let i = 0; i < 5; i++) {
    const page = await getPhotos(ev.id, { before, limit: 1000, includeHidden: true });
    all.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1].created_at;
  }
  const photos = all.map((p) => ({
    id: p.id,
    thumb: publicUrl(p.thumb_path),
    web: publicUrl(p.web_path),
    at: p.created_at,
    w: p.width,
    h: p.height,
    color: p.color || '#ddd',
    name: p.original_name,
    hidden: !!p.hidden,
    toPrint: !!p.to_print,
    size: p.print_size || printSizesOf(ev)[0],
    qty: p.print_qty || 1,
  }));
  if (ev.sort_order === 'asc') {
    const nat = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
    photos.sort((a, b) => nat.compare(a.name, b.name));
  }
  const pedidos = await getPrintOrders(ev.id);
  const visibles = photos.filter((p) => !p.hidden).length;
  const vencido = st.estado === 'vencido';

  const aviso =
    sp.pago === 'ok' ? (
      <p className="cli-ok">¡Gracias! El pago se acreditó y tu álbum quedó renovado hasta el {fechaLarga(st.vence)}.</p>
    ) : sp.pago === 'pendiente' ? (
      <p className="cli-ok">El pago quedó pendiente. Apenas Mercado Pago lo acredite, el álbum se renueva solo.</p>
    ) : sp.pago === 'error' ? (
      <p className="err">El pago no se completó. Podés intentarlo de nuevo.</p>
    ) : null;

  const album = (
    <section className={`alb ${st.estado}`}>
      {vencido ? (
        <>
          <h3>Tu álbum venció el {fechaLarga(st.vence)}</h3>
          <p>
            Los invitados ya no lo ven. Tus fotos se guardan hasta el <b>{fechaLarga(st.borra)}</b> (quedan{' '}
            {st.diasBorrado} {st.diasBorrado === 1 ? 'día' : 'días'}). Renovalo y vuelve a estar online al instante, o
            descargá todas las fotos.
          </p>
        </>
      ) : (
        <>
          <h3>
            {st.dias === 1 ? 'Tu álbum vence mañana' : `Tu álbum está online ${st.dias} días más`}
          </h3>
          <p>
            Vence el <b>{fechaLarga(st.vence)}</b>. Podés extenderlo por {mes} al mes o {anio} al año, o descargar todas las
            fotos antes de esa fecha.
          </p>
        </>
      )}
      <Renovar mes={mes} anio={anio} />
      <DescargarTodo total={photos.length} slug={ev.slug} />
    </section>
  );

  return (
    <main className="pn cli" data-theme={ev.theme}>
      <div className="pn-top">
        <div>
          <h2 style={{ marginBottom: 6 }}>Tu galería</h2>
          <h1>{ev.name}</h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginTop: 4 }}>
            {visibles} visibles · {photos.length - visibles} ocultas
          </p>
        </div>
        <div className="row">
          <a className="btn ghost" href={`${siteUrl()}/e/${ev.slug}`} target="_blank" rel="noreferrer">
            Ver galería ↗
          </a>
          <form action={clientLogout}>
            <button className="btn ghost">Salir</button>
          </form>
        </div>
      </div>
      {aviso}
      {album}
      {!vencido && (<>
      <p className="cli-help">
        Tocá una foto para verla grande. Ahí podés <b>seleccionarla para imprimir</b> (con tamaño y cantidad),
        ocultarla de la galería o borrarla. Cuando termines, tocá <b>Enviar al laboratorio</b>: vas a ver una vista previa
        antes de confirmar.
      </p>
      <ClientPhotos photos={photos} eventName={ev.name} sizes={printSizesOf(ev)} />
      </>)}

      {pedidos.length > 0 && (
        <section className="cli-hist">
          <h2>Pedidos enviados</h2>
          {pedidos.map((o) => (
            <details key={o.id} className="cli-hist-it">
              <summary>
                <b>Pedido #{o.number}</b>
                <span>
                  {fechaAR(o.created_at)} · {o.total_photos} fotos · {o.total_copies} copias · {sizeSummary(o.items)}
                </span>
                <span className={`cli-st ${o.status}`}>{o.status === 'impreso' ? 'Impreso' : 'Recibido'}</span>
              </summary>
              <div className="cli-hist-list">
                {o.items.map((i) => (
                  <div key={i.id} className="cli-modal-row">
                    <img src={i.thumb} alt="" />
                    <span className="n">{i.name}</span>
                    <span>{i.size} cm</span>
                    <span className="q">× {i.qty}</span>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </section>
      )}
    </main>
  );
}
