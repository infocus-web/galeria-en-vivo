import Link from 'next/link';
import QRCode from 'qrcode';
import { countPhotos, db, fechaAR, getPrecios, getPhotos, getPrintOrder, getPrintOrders, printSizesOf, publicUrl, siteUrl, sizeSummary, type EventRow } from '@/lib/server';
import { deleteEvent, deleteOrder, extendEvent, setOrderStatus } from '@/app/admin/actions';
import { albumStatus, fechaLarga, pesos } from '@/lib/album';
import EventSettings from './EventSettings';
import CopyButton from './CopyButton';
import WebUploader from './WebUploader';
import CarpetaVigilada from './CarpetaVigilada';
import FotosPanel from './FotosPanel';
import Reexportadas from './Reexportadas';
import VentaEvento from './VentaEvento';
import VentasEvento from './VentasEvento';
import { estadoConexion } from '@/lib/mp';
import IndexarCaras from './IndexarCaras';
import { muestrasDesactualizadas } from '@/lib/muestras';
import { nivelSuavizado } from '@/lib/suavizado';

/**
 * Panel de un evento: lo usan /admin/[id] (admin) y /panel/eventos/[id] (fotógrafo dueño).
 * El acceso se chequea antes, en la página, y otra vez en cada acción.
 * Extender el álbum, los pagos y el script de la notebook quedan solo para el admin.
 */
export default async function PanelEvento({ ev, admin }: { ev: EventRow; admin: boolean }) {
  const base = admin ? `/admin/${ev.id}` : `/panel/eventos/${ev.id}`;

  const link = `${siteUrl()}/e/${ev.slug}`;
  const [qr, total] = await Promise.all([
    QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }),
    countPhotos(ev.id),
  ]);
  // Todas las fotos del evento (de a 1000), las más nuevas primero
  const photos: Awaited<ReturnType<typeof getPhotos>> = [];
  for (let i = 0, before: string | undefined; i < 10; i++) {
    const page = await getPhotos(ev.id, { limit: 1000, includeHidden: true, before });
    photos.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1].created_at;
  }
  const [pedido, pedidos, precios] = await Promise.all([getPrintOrder(ev.id, printSizesOf(ev)), getPrintOrders(ev.id), getPrecios(ev.id)]);
  // Fotos retocadas que esperan que el fotógrafo decida (reemplazar / subir como nueva / descartar)
  const { data: reex } = await db()
    .from('gv_reexportadas')
    .select('id,photo_id,original_name,thumb_path')
    .eq('event_id', ev.id)
    .order('created_at', { ascending: true });
  // Fotos en venta cuya muestra todavía tiene un difuminado distinto del elegido
  const suavizado = nivelSuavizado(ev.suavizado);
  const desactualizadas = ev.modo === 'venta' ? ((await muestrasDesactualizadas(ev.id, suavizado)).count ?? 0) : 0;
  const thumbDe = new Map(photos.map((p) => [p.id, p.thumb_path]));
  const st = albumStatus(ev);
  const mp = ev.fotografo_id ? await estadoConexion(ev.fotografo_id) : { conectado: false };
  const { data: pagos } = !admin ? { data: null } : await db()
    .from('gv_payments')
    .select('*')
    .eq('event_id', ev.id)
    .in('status', ['aprobado', 'manual'])
    .order('created_at', { ascending: false })
    .limit(20);
  const ESTADO = { activo: 'Online', por_vencer: 'Por vencer', vencido: 'Vencido (en gracia)', archivado: 'Borrado' };
  const cmd = `node subir.mjs --evento ${ev.slug} --carpeta "RUTA\\A\\TU\\CARPETA"`;

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <Link href="/panel/eventos" className="app-volver">
            ← Eventos
          </Link>
          <h1 style={{ marginTop: 6 }}>{ev.name}</h1>
          {ev.subtitle && <p style={{ color: 'var(--muted)' }}>{ev.subtitle}</p>}
        </div>
        <a className="btn ghost" href={link} target="_blank" rel="noreferrer">
          Ver galería ↗
        </a>
      </div>

      <Reexportadas
        items={(reex ?? []).map((r) => ({
          id: r.id as string,
          name: r.original_name as string,
          antes: thumbDe.has(r.photo_id) ? publicUrl(thumbDe.get(r.photo_id)!) : null,
          despues: publicUrl(r.thumb_path as string),
        }))}
      />

      {ev.modo === 'venta' && <VentasEvento eventId={ev.id} />}

      {pedidos.length > 0 && (
        <section className="pn-card pedido" style={{ marginBottom: 18 }}>
          <h2>Pedidos de impresión del cliente</h2>
          <div style={{ display: 'grid', gap: 10 }}>
            {pedidos.map((o, k) => {
              const texto = o.items.map((i) => `${i.name} - ${i.size} x${i.qty}`).join('\n');
              return (
                <details key={o.id} className="pedido-o" open={k === 0 && o.status === 'pendiente'}>
                  <summary>
                    <b>Pedido #{o.number}</b>
                    <span>
                      {fechaAR(o.created_at)} · {o.total_photos} fotos · {o.total_copies} copias — {sizeSummary(o.items)}
                    </span>
                    <span className={`pn-tag ${o.status === 'impreso' ? 'on' : 'print'}`}>
                      {o.status === 'impreso' ? '✓ Impreso' : 'Pendiente'}
                    </span>
                  </summary>
                  <div className="row" style={{ margin: '12px 0' }}>
                    <a className="btn" href={`/api/admin/zip?pedido=${o.id}`}>
                      Descargar ZIP
                    </a>
                    <CopyButton text={texto} label="Copiar lista" />
                    <form action={setOrderStatus}>
                      <input type="hidden" name="id" value={o.id} />
                      <input type="hidden" name="status" value={o.status === 'impreso' ? 'pendiente' : 'impreso'} />
                      <button className="btn ghost">{o.status === 'impreso' ? 'Marcar pendiente' : 'Marcar como impreso'}</button>
                    </form>
                    <form action={deleteOrder}>
                      <input type="hidden" name="id" value={o.id} />
                      <button className="btn danger">Borrar pedido</button>
                    </form>
                  </div>
                  <div className="pedido-grid">
                    {o.items.map((i) => (
                      <div key={i.id} className="pedido-it">
                        <img src={i.thumb} alt="" loading="lazy" />
                        <div>
                          <b>{i.name}</b>
                          <span>
                            {i.size} cm · {i.qty} {i.qty === 1 ? 'copia' : 'copias'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      )}

      {pedido.items.length > 0 && (
        <section className="pn-card" style={{ marginBottom: 18 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0 }}>El cliente está eligiendo (todavía no envió)</h2>
            <a className="btn ghost" href={`/api/admin/zip?evento=${ev.id}`}>
              Descargar ZIP de la selección
            </a>
          </div>
          <p style={{ fontSize: 14 }}>
            {pedido.items.length} fotos · {pedido.copias} copias — {pedido.porTamano.map(([s, n]) => `${n} × ${s}`).join(' · ')}
          </p>
        </section>
      )}

      <div className="pn-two">
        <aside style={{ display: 'grid', gap: 18, alignContent: 'start' }}>
          <section className="pn-card" style={{ display: 'grid', gap: 14 }}>
            <h2 style={{ margin: 0 }}>QR para los invitados</h2>
            <div className="qr-box" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="link">{link}</p>
            <div className="row">
              <CopyButton text={link} label="Copiar link" />
              <a className="btn ghost" href={`/api/qr/${ev.slug}`} download={`qr-${ev.slug}.png`}>
                QR en PNG
              </a>
              <Link className="btn ghost" href={`${base}/cartel`}>
                Cartel A5
              </Link>
              <a className="btn ghost" href={`/e/${ev.slug}/pantalla`} target="_blank" rel="noopener">
                Pantalla en vivo
              </a>
            </div>
            <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0 }}>
              La <b>pantalla en vivo</b> es para proyectar en el salón o mostrar en una tele: va pasando las fotos y, apenas
              subís una, la muestra primero con el QR en la esquina. Doble clic o la tecla F para pantalla completa.
            </p>
          </section>

          <IndexarCaras eventId={ev.id} />

          {admin && (
          <section className="pn-card" style={{ display: 'grid', gap: 10 }}>
            <h2 style={{ margin: 0 }}>Subida automática (notebook)</h2>
            <p style={{ fontSize: 13, color: 'var(--muted)' }}>
              En la carpeta <code>uploader</code>, cambiá la ruta por la carpeta donde caen las fotos:
            </p>
            <div className="code">{cmd}</div>
            <CopyButton text={cmd} label="Copiar comando" />
          </section>
          )}
        </aside>

        <div style={{ display: 'grid', gap: 18, alignContent: 'start' }}>

          <section className="pn-card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0 }}>Álbum online</h2>
              <span className={`pn-tag alb-${st.estado}`}>{ESTADO[st.estado]}</span>
            </div>
            <p style={{ fontSize: 14, marginTop: 10 }}>
              {st.estado === 'archivado'
                ? `Las fotos se borraron el ${fechaAR(ev.archived_at!)}.`
                : st.estado === 'vencido'
                  ? `Venció el ${fechaLarga(st.vence)}. Las fotos se borran el ${fechaLarga(st.borra)} (en ${st.diasBorrado} días).`
                  : `Vence el ${fechaLarga(st.vence)} (en ${st.dias} días). Si no renueva, se borra el ${fechaLarga(st.borra)}.`}
            </p>
            {admin && st.estado !== 'archivado' && (
              <div className="row" style={{ marginTop: 10 }}>
                {[1, 12].map((m) => (
                  <form key={m} action={extendEvent}>
                    <input type="hidden" name="id" value={ev.id} />
                    <input type="hidden" name="months" value={m} />
                    <button className="btn ghost">Extender {m === 1 ? '1 mes' : '1 año'}</button>
                  </form>
                ))}
                <form action={extendEvent} className="row">
                  <input type="hidden" name="id" value={ev.id} />
                  <input type="date" name="fecha" required className="pn-date" />
                  <button className="btn ghost">Fijar fecha</button>
                </form>
              </div>
            )}
            {!!pagos?.length && (
              <div className="alb-pagos">
                {pagos.map((p) => (
                  <div key={p.id}>
                    {fechaAR(p.created_at)} · {p.plan === 'manual' ? `Extensión manual ${p.months} ${p.months === 1 ? 'mes' : 'meses'}` : `Mercado Pago ${p.plan === 'anio' ? '1 año' : '1 mes'} · ${pesos(p.amount)}`}
                  </div>
                ))}
              </div>
            )}
            {!ev.client_email && (
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>
                Cargá el mail del cliente en Opciones: es obligatorio y le llegan los avisos de vencimiento. Mientras falte, los avisos te llegan a vos.
              </p>
            )}
          </section>

          <section className="pn-card">
            <h2>Venta de fotos</h2>
            <VentaEvento eventId={ev.id} modo={ev.modo ?? 'libre'} precios={precios} tamanos={printSizesOf(ev)} conFotos={total > 0}
              mpConectado={mp.conectado}
              admin={admin}
              entrega={{ minimo: ev.copias_minimo ?? null, retiro: ev.copias_retiro ?? true, lugar: ev.copias_retiro_lugar ?? null, envio: ev.copias_envio ?? null }}
              lupa={ev.lupa ?? 'nitida'}
              suavizado={suavizado}
              desactualizadas={desactualizadas}
            />
          </section>

          <section className="pn-card">
            <h2>Subir fotos</h2>
            <WebUploader slug={ev.slug} total={total} />
          </section>

          <section className="pn-card">
            <h2>Subida automática</h2>
            <CarpetaVigilada slug={ev.slug} />
          </section>

          <section className="pn-card">
            <h2>Opciones</h2>
            <EventSettings
              ev={ev}
              admin={admin}
              logoUrl={ev.logo_path ? publicUrl(ev.logo_path) : null}
              coverUrl={ev.cover_path ? publicUrl(ev.cover_path) : null}
              linkCliente={`${siteUrl()}/cliente`}
            />
          </section>

          <section className="pn-card">
            <FotosPanel
              eventId={ev.id}
              total={total}
              orden={ev.sort_order ?? 'desc'}
              fotos={photos.map((p) => ({
                id: p.id,
                thumb: publicUrl(p.thumb_path),
                name: p.original_name,
                color: p.color,
                hidden: p.hidden,
                to_print: p.to_print,
                pos: p.posicion ?? null,
                tomada: p.tomada_at ?? null,
                at: p.created_at,
              }))}
            />
          </section>

          <section className="pn-card" style={{ borderColor: 'rgba(255,123,123,.25)' }}>
            <h2>Borrar evento</h2>
            <form action={deleteEvent} className="f">
              <input type="hidden" name="id" value={ev.id} />
              <input type="hidden" name="desde" value={admin ? 'admin' : 'panel'} />
              <label>
                Borra el evento y todas sus fotos para siempre. Escribí BORRAR para confirmar.
                <input type="text" name="confirm" pattern="BORRAR" required autoComplete="off" />
              </label>
              <div>
                <button className="btn danger">Borrar evento</button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
