import Link from 'next/link';
import { linkRed } from '@/lib/redes';
import { db, publicUrl } from '@/lib/server';
import { FOTOGRAFO_FIELDS, type Fotografo } from '@/lib/acceso';
import { cambiarFotografo } from '../actions';

export const dynamic = 'force-dynamic';

const ESTADO = { pendiente: 'Pendiente', aprobado: 'Aprobado', suspendido: 'Suspendido' } as const;
const ORDEN = { pendiente: 0, aprobado: 1, suspendido: 2 } as const;

function Boton({ id, campo, valor, children, clase = 'ghost' }: { id: string; campo: 'estado' | 'plan'; valor: string; children: React.ReactNode; clase?: string }) {
  return (
    <form action={cambiarFotografo}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name={campo} value={valor} />
      <button className={`btn ${clase}`}>{children}</button>
    </form>
  );
}

export default async function Fotografos() {
  const sb = db();
  const [{ data }, { data: evs }, { data: admins }, { data: cfg }] = await Promise.all([
    sb.from('fotografos').select(FOTOGRAFO_FIELDS).order('creado_en', { ascending: false }),
    sb.from('gv_events').select('fotografo_id'),
    sb.from('admins').select('user_id'),
    sb.from('config_plataforma').select('*').maybeSingle(),
  ]);
  const lista = ((data ?? []) as Fotografo[]).sort((a, b) => ORDEN[a.estado] - ORDEN[b.estado]);
  const eventos = new Map<string, number>();
  for (const e of evs ?? []) if (e.fotografo_id) eventos.set(e.fotografo_id, (eventos.get(e.fotografo_id) || 0) + 1);
  const esAdmin = new Set((admins ?? []).map((a) => a.user_id as string));

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <Link href="/admin" style={{ color: 'var(--muted)', fontSize: 13, textDecoration: 'none' }}>
            ← Eventos
          </Link>
          <h1 style={{ marginTop: 6 }}>Fotógrafos</h1>
        </div>
        {cfg && (
          <p className="ft-planes">
            Gratis: {Number(cfg.comision_gratis_pct)} % por venta · Pro: {Number(cfg.comision_pro_pct)} % + $
            {Number(cfg.cuota_pro_mensual).toLocaleString('es-AR')}/mes
          </p>
        )}
      </div>

      {lista.length === 0 ? (
        <p style={{ color: 'var(--muted)' }}>Todavía no se registró nadie.</p>
      ) : (
        <div className="ft-lista">
          {lista.map((f) => (
            <article key={f.id} className={`pn-card ft ft-${f.estado}`}>
              <div className="ft-id">
                {f.logo_path ? (
                  <img src={publicUrl(f.logo_path)} alt="" className="ft-logo" />
                ) : (
                  <span className="ft-ini" style={f.color_marca ? { background: f.color_marca } : undefined} aria-hidden>
                    {f.nombre.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div>
                  <b>
                    {f.nombre}
                    {esAdmin.has(f.id) && <span className="pn-tag">Admin</span>}
                  </b>
                  <span>
                    {f.email}
                    {f.whatsapp ? ` · ${f.whatsapp}` : ''}
                    {f.instagram && (
                      <>
                        {' · '}
                        <a href={linkRed(f.instagram).href} target="_blank" rel="noreferrer">
                          {linkRed(f.instagram).texto}
                        </a>
                      </>
                    )}
                  </span>
                  <span>
                    Desde el {new Date(f.creado_en).toLocaleDateString('es-AR')} · {eventos.get(f.id) || 0}{' '}
                    {eventos.get(f.id) === 1 ? 'evento' : 'eventos'}
                  </span>
                </div>
              </div>
              <div className="ft-estado">
                <span className={`pn-tag ft-tag-${f.estado}`}>{ESTADO[f.estado]}</span>
                <span className="pn-tag">{f.plan === 'pro' ? 'Pro' : 'Gratis'}</span>
              </div>
              <div className="row ft-acc">
                <Link className="btn ghost" href={`/admin/fotografos/${f.id}/ver`}>
                  Ver como fotógrafo
                </Link>
                {f.estado !== 'aprobado' && (
                  <Boton id={f.id} campo="estado" valor="aprobado" clase="">
                    {f.estado === 'pendiente' ? 'Aprobar' : 'Reactivar'}
                  </Boton>
                )}
                {f.estado !== 'suspendido' && !esAdmin.has(f.id) && (
                  <Boton id={f.id} campo="estado" valor="suspendido" clase="danger">
                    Suspender
                  </Boton>
                )}
                <Boton id={f.id} campo="plan" valor={f.plan === 'pro' ? 'gratis' : 'pro'}>
                  {f.plan === 'pro' ? 'Pasar a Gratis' : 'Pasar a Pro'}
                </Boton>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
