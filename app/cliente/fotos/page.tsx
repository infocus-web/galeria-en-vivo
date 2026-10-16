import { redirect } from 'next/navigation';
import { getClientEvent } from '@/lib/client';
import { fechaAR, getPhotos, getPrintOrders, printSizesOf, publicUrl, siteUrl, sizeSummary, type PhotoRow } from '@/lib/server';
import { clientLogout } from '../actions';
import ClientPhotos from './ClientPhotos';

export const dynamic = 'force-dynamic';

export default async function ClienteFotos() {
  const ev = await getClientEvent();
  if (!ev) redirect('/cliente');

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
      <p className="cli-help">
        Tocá una foto para verla grande y hacer zoom. Marcá <b>Imprimir</b> en las que quieras en papel.
        <br />
        Tocá <b>Ocultar</b> para que una foto deje de verse en la galería (podés volver a mostrarla cuando quieras).
        <b> Borrar</b> la elimina para siempre.
      </p>
      <ClientPhotos photos={photos} eventName={ev.name} sizes={printSizesOf(ev)} />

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
