import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { pesos } from '@/lib/precios';
import { db, fechaAR } from '@/lib/server';
import type { Venta } from '@/lib/ventas';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Ventas · Fotos en vivo' };

export default async function Ventas({ searchParams }: { searchParams: Promise<{ evento?: string }> }) {
  const f = await requireFotografo();
  const { evento } = await searchParams;
  const sb = db();
  const [{ data }, { data: evs }] = await Promise.all([
    sb.from('gv_ventas').select('*').eq('fotografo_id', f.id).in('estado', ['aprobado', 'reintegrado']).order('created_at', { ascending: false }).limit(1000),
    sb.from('gv_events').select('id,name,modo').eq('fotografo_id', f.id).order('created_at', { ascending: false }),
  ]);
  const nombres = new Map((evs ?? []).map((e) => [e.id as string, e.name as string]));
  const todas = (data ?? []) as Venta[];
  const ventas = evento ? todas.filter((v) => v.event_id === evento) : todas;
  const ok = ventas.filter((v) => v.estado === 'aprobado');

  const ahora = new Date();
  const mes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const mesAnt = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
  const fecha = (v: Venta) => new Date(v.pagado_at || v.created_at);
  const suma = (l: Venta[]) => l.reduce((s, v) => s + v.total - v.comision, 0);
  const esteMes = ok.filter((v) => fecha(v) >= mes);
  const anterior = ok.filter((v) => fecha(v) >= mesAnt && fecha(v) < mes);
  const conVenta = (evs ?? []).filter((e) => e.modo === 'venta');
  const nombreMes = (d: Date) => d.toLocaleDateString('es-AR', { month: 'long' });

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Ventas</h1>
          <p className="app-bajada">Todo lo que compraron tus invitados. Los importes son netos de la comisión de la plataforma.</p>
        </div>
      </div>

      {todas.length === 0 ? (
        <div className="ini-vacio">
          <h3>Todavía no vendiste fotos</h3>
          <p>
            Para vender, creá un evento nuevo, elegí <b>Venta</b> en «Venta de fotos», poné tus precios y conectá Mercado Pago en Mi estudio. Los
            invitados ven las fotos con marca de agua y las compran desde el celular.
          </p>
          <div className="row">
            <Link className="btn" href="/panel/eventos">
              Ir a mis eventos
            </Link>
            <Link className="btn ghost" href="/panel/ayuda#vender">
              Cómo funciona la venta
            </Link>
          </div>
        </div>
      ) : (
        <>
          <p className="ini-num">
            <span>
              <b>{pesos(suma(esteMes))}</b> en {nombreMes(mes)}
              <em> · {esteMes.length} {esteMes.length === 1 ? 'compra' : 'compras'}</em>
            </span>
            <span>
              <b>{pesos(suma(anterior))}</b> en {nombreMes(mesAnt)}
            </span>
            <span>
              <b>{pesos(suma(ok))}</b> en total
            </span>
          </p>

          {conVenta.length > 1 && (
            <nav className="app-filtros" aria-label="Filtrar por evento">
              <a href="/panel/ventas" className={!evento ? 'on' : ''}>
                Todos los eventos
              </a>
              {conVenta.map((e) => (
                <a key={e.id} href={`/panel/ventas?evento=${e.id}`} className={evento === e.id ? 'on' : ''}>
                  {e.name}
                </a>
              ))}
            </nav>
          )}

          <ul className="vt-lista-g">
            {ventas.map((v) => (
              <li key={v.id} className={v.estado === 'reintegrado' ? 'reint' : ''}>
                <div className="vt-lg-quien">
                  <b>{v.comprador_nombre}</b>
                  <span>
                    {fechaAR(v.pagado_at || v.created_at)} · <Link href={`/panel/eventos/${v.event_id}`}>{nombres.get(v.event_id) ?? 'Evento'}</Link>
                  </span>
                </div>
                <p className="vt-lg-items">{v.items.map((l) => `${l.cantidad > 1 ? `${l.cantidad} × ` : ''}${l.titulo}`).join(' · ')}</p>
                <div className="vt-lg-monto">
                  {v.estado === 'reintegrado' ? (
                    <span className="pn-tag">Reintegrada</span>
                  ) : (
                    <>
                      <b>{pesos(v.total - v.comision)}</b>
                      {v.comision > 0 && <small>de {pesos(v.total)}</small>}
                    </>
                  )}
                  {v.copias.length > 0 && v.estado === 'aprobado' && (
                    <span className={`pn-tag ${v.estado_copias === 'entregado' ? 'on' : 'print'}`}>
                      {v.estado_copias === 'entregado' ? 'Copias entregadas' : 'Copias por entregar'}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
