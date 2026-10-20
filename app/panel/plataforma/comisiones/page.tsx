import type { Metadata } from 'next';
import Link from 'next/link';
import { pesos } from '@/lib/precios';
import { db, fechaAR } from '@/lib/server';
import { soloAdmin } from '../admin';
import { FormEspecial, FormPlanes } from './Formularios';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Comisiones · Fotos en vivo' };

type FilaVenta = {
  id: string;
  event_id: string;
  fotografo_id: string | null;
  comprador_nombre: string;
  total: number;
  comision: number;
  created_at: string;
  pagado_at: string | null;
};

/**
 * Comisiones de la plataforma: lo que se queda de cada venta de los otros fotógrafos.
 * Mercado Pago la separa sola en cada pago (marketplace_fee, lib/mp.ts) y la manda a la cuenta
 * dueña de la aplicación. Acá se ve cuánto entró y se cambian los porcentajes (lib/ventas.ts → comisionPct).
 */
export default async function Comisiones() {
  await soloAdmin();
  const sb = db();
  const [{ data: v }, { data: fots }, { data: admins }, { data: cfg }, { data: evs }] = await Promise.all([
    sb
      .from('gv_ventas')
      .select('id,event_id,fotografo_id,comprador_nombre,total,comision,created_at,pagado_at')
      .eq('estado', 'aprobado')
      .order('created_at', { ascending: false })
      .limit(5000),
    sb.from('fotografos').select('id,nombre,plan,estado,comision_pct').order('nombre'),
    sb.from('admins').select('user_id'),
    sb.from('config_plataforma').select('comision_gratis_pct,comision_pro_pct').eq('id', 1).maybeSingle(),
    sb.from('gv_events').select('id,name'),
  ]);
  const ventas = (v ?? []) as FilaVenta[];
  const esAdmin = new Set((admins ?? []).map((a) => a.user_id as string));
  const eventos = new Map((evs ?? []).map((e) => [e.id as string, e.name as string]));
  const pctGratis = Number(cfg?.comision_gratis_pct ?? 10);
  const pctPro = Number(cfg?.comision_pro_pct ?? 2);

  const ahora = new Date();
  const mes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
  const mesAnt = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
  const fecha = (x: FilaVenta) => new Date(x.pagado_at || x.created_at);
  const com = (l: FilaVenta[]) => l.reduce((s, x) => s + x.comision, 0);
  const esteMes = ventas.filter((x) => fecha(x) >= mes);
  const anterior = ventas.filter((x) => fecha(x) >= mesAnt && fecha(x) < mes);
  const nombreMes = (d: Date) => d.toLocaleDateString('es-AR', { month: 'long' });

  // Por fotógrafo: lo vendido y la comisión que dejó (los que más dejaron primero)
  const porFot = new Map<string, { vendido: number; comision: number; n: number }>();
  for (const x of ventas) {
    if (!x.fotografo_id) continue;
    const a = porFot.get(x.fotografo_id) ?? { vendido: 0, comision: 0, n: 0 };
    porFot.set(x.fotografo_id, { vendido: a.vendido + x.total, comision: a.comision + x.comision, n: a.n + 1 });
  }
  const nombres = new Map((fots ?? []).map((f) => [f.id as string, f.nombre as string]));
  const filas = (fots ?? [])
    .filter((f) => f.estado !== 'pendiente' || porFot.has(f.id))
    .map((f) => {
      const admin = esAdmin.has(f.id);
      const delPlan = f.plan === 'pro' ? pctPro : pctGratis;
      const especial = f.comision_pct === null || f.comision_pct === undefined ? null : Number(f.comision_pct);
      return {
        id: f.id as string,
        nombre: f.nombre as string,
        plan: f.plan === 'pro' ? 'Pro' : 'Gratis',
        admin,
        delPlan,
        especial,
        vigente: admin ? 0 : (especial ?? delPlan),
        ...(porFot.get(f.id) ?? { vendido: 0, comision: 0, n: 0 }),
      };
    })
    .sort((a, b) => Number(a.admin) - Number(b.admin) || b.comision - a.comision || a.nombre.localeCompare(b.nombre));

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Comisiones</h1>
          <p className="app-bajada">
            Lo que te queda de cada venta de los otros fotógrafos. Mercado Pago lo separa solo en cada pago y lo deposita en la cuenta
            dueña de la aplicación de Fotos en vivo. Tus propias ventas no pagan comisión.
          </p>
        </div>
      </div>

      <p className="ini-num">
        <span>
          <b>{pesos(com(esteMes))}</b> en {nombreMes(mes)}
          <em> · {esteMes.length} {esteMes.length === 1 ? 'venta' : 'ventas'}</em>
        </span>
        <span>
          <b>{pesos(com(anterior))}</b> en {nombreMes(mesAnt)}
        </span>
        <span>
          <b>{pesos(com(ventas))}</b> en total
        </span>
      </p>

      <section className="pn-card cm-sec">
        <h2>Porcentaje por plan</h2>
        <p className="cm-nota">Se aplica a las ventas nuevas. Las que ya se cobraron no cambian.</p>
        <FormPlanes gratis={pctGratis} pro={pctPro} />
      </section>

      <section className="pn-card cm-sec">
        <h2>Por fotógrafo</h2>
        <p className="cm-nota">
          Para darle a alguien un porcentaje distinto al de su plan, escribilo y guardá. Vacío = usa el de su plan. El plan se cambia en{' '}
          <Link href="/panel/plataforma">Fotógrafos</Link>.
        </p>
        {filas.length === 0 ? (
          <p className="cm-nota">Todavía no hay fotógrafos aprobados.</p>
        ) : (
          <ul className="cm-lista">
            {filas.map((f) => (
              <li key={f.id}>
                <div className="cm-quien">
                  <b>{f.nombre}</b>
                  <span>
                    {f.admin ? (
                      'Admin · no paga comisión'
                    ) : (
                      <>
                        {f.plan} · paga {f.vigente}%{f.especial !== null && <em className="cm-tag">especial</em>}
                      </>
                    )}
                  </span>
                </div>
                <div className="cm-cifras">
                  <span>
                    Vendió <b>{pesos(f.vendido)}</b>
                  </span>
                  <span>
                    Te dejó <b>{pesos(f.comision)}</b>
                  </span>
                </div>
                {!f.admin && <FormEspecial id={f.id} actual={f.especial} delPlan={f.delPlan} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pn-card cm-sec">
        <h2>Últimas ventas</h2>
        {ventas.length === 0 ? (
          <p className="cm-nota">Todavía no hay ventas cobradas. Cuando un invitado compre, aparece acá con tu comisión.</p>
        ) : (
          <ul className="cm-ventas">
            {ventas.slice(0, 100).map((x) => (
              <li key={x.id}>
                <div className="cm-quien">
                  <b>{(x.fotografo_id && nombres.get(x.fotografo_id)) || 'Sin fotógrafo'}</b>
                  <span>
                    {fechaAR(x.pagado_at || x.created_at)} · <Link href={`/panel/eventos/${x.event_id}`}>{eventos.get(x.event_id) ?? 'Evento'}</Link> ·{' '}
                    {x.comprador_nombre}
                  </span>
                </div>
                <div className="cm-monto">
                  <b>{pesos(x.comision)}</b>
                  <small>de {pesos(x.total)}</small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
