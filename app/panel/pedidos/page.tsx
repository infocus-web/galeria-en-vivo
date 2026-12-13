import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { estadoCopiasVenta, setOrderStatus } from '@/app/admin/actions';
import { db, fechaAR, publicUrl, sizeSummary, type PrintOrder } from '@/lib/server';
import type { Venta } from '@/lib/ventas';
import { estiloVista } from '@/lib/encuadre';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Pedidos · Fotos en vivo' };

const COPIAS = {
  pendiente: { txt: 'Por imprimir', sig: 'en_proceso', accion: 'Empecé a imprimir' },
  en_proceso: { txt: 'Imprimiendo', sig: 'entregado', accion: 'Marcar entregadas' },
  entregado: { txt: 'Entregadas', sig: 'pendiente', accion: 'Volver a pendiente' },
} as const;

/** Todo lo que hay que imprimir o entregar, de todos los eventos, en un solo lugar. */
export default async function Pedidos() {
  const f = await requireFotografo();
  const sb = db();
  const { data: evs } = await sb.from('gv_events').select('id,name,copias_retiro_lugar').eq('fotografo_id', f.id);
  const ids = (evs ?? []).map((e) => e.id as string);
  const evento = new Map((evs ?? []).map((e) => [e.id as string, e as { id: string; name: string; copias_retiro_lugar: string | null }]));

  const [{ data: vts }, { data: ords }] = await Promise.all([
    sb.from('gv_ventas').select('*').eq('fotografo_id', f.id).eq('estado', 'aprobado').neq('estado_copias', 'entregado').order('pagado_at', { ascending: true }),
    ids.length
      ? sb.from('gv_print_orders').select('*').in('event_id', ids).eq('status', 'pendiente').order('created_at', { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);
  const copias = ((vts ?? []) as Venta[]).filter((v) => v.copias.length > 0);
  const ordenes = (ords ?? []) as (PrintOrder & { event_id: string })[];

  // Miniaturas de las fotos con copias pedidas
  const fotoIds = [...new Set(copias.flatMap((v) => v.copias.map((c) => c.foto)))];
  const mini = new Map<string, string>();
  const medida = new Map<string, [number, number]>();
  for (let i = 0; i < fotoIds.length; i += 200) {
    const { data } = await sb.from('gv_photos').select('id,thumb_path,width,height').in('id', fotoIds.slice(i, i + 200));
    data?.forEach((p) => {
      mini.set(p.id as string, publicUrl(p.thumb_path as string));
      medida.set(p.id as string, [p.width as number, p.height as number]);
    });
  }

  const nada = copias.length === 0 && ordenes.length === 0;

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Pedidos</h1>
          <p className="app-bajada">Lo que tenés que imprimir o entregar, de todos tus eventos.</p>
        </div>
      </div>

      {nada && (
        <div className="ini-vacio">
          <h3>No hay nada pendiente</h3>
          <p>
            Acá aparecen las copias impresas que compran tus invitados y los pedidos de impresión que te envían tus clientes desde su
            galería.
          </p>
        </div>
      )}

      {copias.length > 0 && (
        <section className="pd-seccion" aria-labelledby="pd-copias">
          <h2 id="pd-copias">
            Copias vendidas por entregar <span className="ini-cuenta">{copias.length}</span>
          </h2>
          <ul className="pd-lista">
            {copias.map((v) => {
              const c = COPIAS[v.estado_copias];
              const ev = evento.get(v.event_id);
              const wa = (v.comprador_whatsapp || '').replace(/\D/g, '');
              const n = v.copias.reduce((s, x) => s + x.cant, 0);
              return (
                <li key={v.id} className="pn-card pd-item">
                  <div className="pd-cab">
                    <div>
                      <b>{v.comprador_nombre}</b>
                      <span>
                        {fechaAR(v.pagado_at || v.created_at)} · <Link href={`/panel/eventos/${v.event_id}`}>{ev?.name ?? 'Evento'}</Link> · {n}{' '}
                        {n === 1 ? 'copia' : 'copias'}
                      </span>
                    </div>
                    <span className={`pn-tag ${v.estado_copias === 'en_proceso' ? 'on' : 'print'}`}>{c.txt}</span>
                  </div>
                  <div className="vs-thumbs">
                    {v.copias.map((x) => {
                      const src = mini.get(x.foto);
                      const [w, h] = medida.get(x.foto) ?? [3, 2];
                      return (
                        <span key={`${x.foto}-${x.tamano}`}>
                          {src &&
                            (x.encuadre ? (
                              // 13/12/2026: la parte que eligió el invitado, en blanco y negro si la pidió así
                              <span
                                className="enc-vista"
                                role="img"
                                aria-label={`Encuadre elegido${x.encuadre.byn ? ', blanco y negro' : ''}`}
                                style={estiloVista(src, x.encuadre, w, h, 56)}
                              />
                            ) : (
                              <img src={src} alt="" loading="lazy" />
                            ))}
                          <small>
                            {x.tamano} × {x.cant}
                            {x.encuadre?.byn ? ' · B y N' : ''}
                            {x.encuadre?.aceptaRiesgo ? ' · ⚠ zoom' : ''}
                          </small>
                        </span>
                      );
                    })}
                  </div>
                  <p className="pd-entrega">
                    {v.entrega === 'envio' ? (
                      <>
                        <b>Envío a domicilio:</b> {v.direccion}
                      </>
                    ) : (
                      <>
                        <b>Retira en persona</b>
                        {ev?.copias_retiro_lugar ? ` · ${ev.copias_retiro_lugar}` : ''}
                      </>
                    )}
                  </p>
                  <div className="row">
                    <a className="btn" href={`/api/panel/copias/${v.id}`} download>
                      Descargar para imprimir
                    </a>
                    <form action={estadoCopiasVenta}>
                      <input type="hidden" name="id" value={v.id} />
                      <input type="hidden" name="estado" value={c.sig} />
                      <button className="btn">{c.accion}</button>
                    </form>
                    {wa && (
                      <a className="btn ghost" href={`https://wa.me/${wa.startsWith('54') ? wa : `549${wa.replace(/^0/, '')}`}`} target="_blank" rel="noreferrer">
                        WhatsApp
                      </a>
                    )}
                    <a className="btn ghost" href={`mailto:${v.comprador_email}`}>
                      Mail
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {ordenes.length > 0 && (
        <section className="pd-seccion" aria-labelledby="pd-imp">
          <h2 id="pd-imp">
            Pedidos de impresión de tus clientes <span className="ini-cuenta">{ordenes.length}</span>
          </h2>
          <ul className="pd-lista">
            {ordenes.map((o) => (
              <li key={o.id} className="pn-card pd-item">
                <div className="pd-cab">
                  <div>
                    <b>
                      Pedido #{o.number} · {evento.get(o.event_id)?.name ?? 'Evento'}
                    </b>
                    <span>
                      {fechaAR(o.created_at)} · {o.total_photos} fotos · {o.total_copies} copias — {sizeSummary(o.items)}
                    </span>
                  </div>
                  <span className="pn-tag print">Pendiente</span>
                </div>
                <div className="vs-thumbs">
                  {o.items.slice(0, 12).map((i) => (
                    <span key={i.id}>
                      <img src={i.thumb} alt="" loading="lazy" />
                      <small>
                        {i.size} × {i.qty}
                      </small>
                    </span>
                  ))}
                  {o.items.length > 12 && <small className="pd-mas">+{o.items.length - 12}</small>}
                </div>
                <div className="row">
                  <a className="btn" href={`/api/admin/zip?pedido=${o.id}`}>
                    Descargar ZIP
                  </a>
                  <form action={setOrderStatus}>
                    <input type="hidden" name="id" value={o.id} />
                    <input type="hidden" name="status" value="impreso" />
                    <button className="btn ghost">Marcar como impreso</button>
                  </form>
                  <Link className="btn ghost" href={`/panel/eventos/${o.event_id}`}>
                    Ver evento
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
