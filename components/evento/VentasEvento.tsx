import { estadoCopiasVenta } from '@/app/admin/actions';
import { pesos } from '@/lib/precios';
import { db, fechaAR, publicUrl } from '@/lib/server';
import type { Venta } from '@/lib/ventas';

const COPIAS = {
  pendiente: { txt: 'Copias por imprimir', sig: 'en_proceso', accion: 'Empecé a imprimir' },
  en_proceso: { txt: 'Imprimiendo', sig: 'entregado', accion: 'Marcar entregadas' },
  entregado: { txt: 'Copias entregadas', sig: 'pendiente', accion: 'Volver a pendiente' },
} as const;

/** Ventas del evento: totales y cada compra, con el seguimiento de las copias impresas. */
export default async function VentasEvento({ eventId }: { eventId: string }) {
  const { data } = await db()
    .from('gv_ventas')
    .select('*')
    .eq('event_id', eventId)
    .in('estado', ['aprobado', 'reintegrado'])
    .order('created_at', { ascending: false })
    .limit(500);
  const ventas = (data ?? []) as Venta[];
  const ok = ventas.filter((v) => v.estado === 'aprobado');
  const bruto = ok.reduce((s, v) => s + v.total, 0);
  const comision = ok.reduce((s, v) => s + v.comision, 0);
  const copiasPend = ok.filter((v) => v.copias.length && v.estado_copias !== 'entregado').length;

  // Miniaturas de las fotos con copias, para preparar la impresión sin buscar
  const idsCopias = [...new Set(ok.flatMap((v) => v.copias.map((c) => c.foto)))];
  const thumbs = new Map<string, { thumb: string; name: string }>();
  for (let i = 0; i < idsCopias.length; i += 200) {
    const { data: fs } = await db().from('gv_photos').select('id,thumb_path,original_name').in('id', idsCopias.slice(i, i + 200));
    fs?.forEach((f) => thumbs.set(f.id as string, { thumb: publicUrl(f.thumb_path as string), name: f.original_name as string }));
  }

  return (
    <section className="pn-card vs" style={{ marginBottom: 18 }}>
      <h2>Ventas</h2>
      <div className="vs-cifras">
        <div>
          <span>Vendido</span>
          <b>{pesos(bruto)}</b>
        </div>
        <div>
          <span>Compras</span>
          <b>{ok.length}</b>
        </div>
        <div>
          <span>Comisión plataforma</span>
          <b>{pesos(comision)}</b>
        </div>
        <div className="vs-neto">
          <span>Te queda</span>
          <b>{pesos(bruto - comision)}</b>
        </div>
      </div>
      <p className="vt-nota">El neto es antes del costo de Mercado Pago, que se descuenta en tu cuenta según el plazo de cobro que tengas elegido.</p>

      {ventas.length === 0 ? (
        <p className="vs-vacio">Todavía no hay ventas. Compartí el QR o el link de la galería: los invitados compran desde el celular.</p>
      ) : (
        <>
          {copiasPend > 0 && (
            <p className="vs-aviso">
              {copiasPend === 1 ? 'Hay 1 compra con copias impresas' : `Hay ${copiasPend} compras con copias impresas`} para preparar.
            </p>
          )}
          <ul className="vs-lista">
            {ventas.map((v) => {
              const c = COPIAS[v.estado_copias];
              const wa = (v.comprador_whatsapp || '').replace(/\D/g, '');
              return (
                <li key={v.id} className={v.estado === 'reintegrado' ? 'reint' : ''}>
                  <div className="vs-fila">
                    <div className="vs-quien">
                      <b>{v.comprador_nombre}</b>
                      <span>
                        {fechaAR(v.pagado_at || v.created_at)} · <a href={`mailto:${v.comprador_email}`}>{v.comprador_email}</a>
                        {wa && (
                          <>
                            {' · '}
                            <a href={`https://wa.me/${wa.startsWith('54') ? wa : `549${wa.replace(/^0/, '')}`}`} target="_blank" rel="noreferrer">
                              WhatsApp
                            </a>
                          </>
                        )}
                      </span>
                    </div>
                    <span className="vs-total">{v.estado === 'reintegrado' ? 'Reintegrada' : pesos(v.total)}</span>
                  </div>
                  <p className="vs-items">{v.items.map((l) => `${l.cantidad > 1 ? `${l.cantidad} × ` : ''}${l.titulo}`).join(' · ')}</p>
                  {v.copias.length > 0 && v.estado === 'aprobado' && (
                    <div className="vs-copias">
                      <div className="vs-thumbs">
                        {v.copias.map((x) => {
                          const t = thumbs.get(x.foto);
                          return (
                            <span key={`${x.foto}-${x.tamano}`} title={t?.name}>
                              {t && <img src={t.thumb} alt="" loading="lazy" />}
                              <small>
                                {x.tamano} × {x.cant}
                              </small>
                            </span>
                          );
                        })}
                      </div>
                      <p className="vs-entrega">
                        {v.entrega === 'envio' ? (
                          <>
                            <b>Envío a domicilio:</b> {v.direccion}
                          </>
                        ) : (
                          <b>Retira en persona</b>
                        )}
                      </p>
                      <form action={estadoCopiasVenta} className="vs-estado">
                        <span className={`pn-tag ${v.estado_copias === 'entregado' ? 'on' : 'print'}`}>{c.txt}</span>
                        <input type="hidden" name="id" value={v.id} />
                        <input type="hidden" name="estado" value={c.sig} />
                        <button className="btn ghost vt-chico">{c.accion}</button>
                      </form>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
