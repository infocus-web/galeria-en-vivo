import 'server-only';
import { db } from '@/lib/server';
import { quitarRegalo, reenviarRegalo } from './acciones';
import { FormRegalo } from './FormRegalo';
import './after-raw.css';

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });

type Lic = { user_id: string; estado: string; vence: string | null; nota: string | null; creado: string };

/** Licencias de After RAW: quién lo usa, hasta cuándo, y regalos sin pasar por Mercado Pago. */
/** Solo para admins: quien la muestra ya lo verificó. */
export default async function Licencias() {
  const sb = db();
  const [{ data: lics }, { data: subs }, usuarios] = await Promise.all([
    sb.from('licencias').select('user_id,estado,vence,nota,creado').order('creado', { ascending: false }).limit(2000),
    sb.from('editor_suscripciones').select('user_id,estado'),
    sb.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);
  const mails = new Map((usuarios.data?.users ?? []).map((u) => [u.id, u.email ?? '']));
  const paga = new Set((subs ?? []).filter((s) => s.estado === 'authorized').map((s) => s.user_id as string));
  const ahora = Date.now();
  const filas = ((lics ?? []) as Lic[]).map((l) => {
    const vigente = l.estado !== 'vencida' && (!l.vence || new Date(l.vence).getTime() > ahora);
    const regalo = !!l.nota?.startsWith('Regalo') && l.nota !== 'Regalo quitado';
    const tipo = !vigente ? 'Vencida' : regalo ? 'Regalo' : l.estado === 'prueba' ? 'Prueba gratis' : paga.has(l.user_id) ? 'Paga' : 'Activa';
    return { ...l, email: mails.get(l.user_id) || 'Cuenta borrada', vigente, regalo, tipo };
  });
  const cuenta = (t: string) => filas.filter((f) => f.tipo === t).length;

  return (
    <>
      <p className="ini-num">
        <span>
          <b>{cuenta('Paga')}</b> pagan
        </span>
        <span>
          <b>{cuenta('Prueba gratis')}</b> en prueba
        </span>
        <span>
          <b>{cuenta('Regalo')}</b> de regalo
        </span>
      </p>

      <section className="pn-card cm-sec">
        <h2>Regalar After RAW</h2>
        <p className="cm-nota">
          Escribí el correo de la persona y elegí por cuánto tiempo. Si ya tenía tiempo pago o de regalo, se le suma. No se le cobra nada ni
          se le pide tarjeta.
        </p>
        <FormRegalo />
      </section>

      <section className="pn-card cm-sec">
        <h2>Licencias</h2>
        {filas.length === 0 ? (
          <p className="cm-nota">Todavía nadie usa After RAW.</p>
        ) : (
          <ul className="cm-lista">
            {filas.map((f) => (
              <li key={f.user_id}>
                <div className="cm-quien">
                  <b>{f.email}</b>
                  <span>
                    {f.tipo}
                    {f.vigente && (f.vence ? ` · hasta el ${fecha(f.vence)}` : ' · para siempre')}
                    {` · alta ${fecha(f.creado)}`}
                    {f.nota && f.regalo && <em className="cm-tag">{f.nota.replace(/^Regalo[^:]*:?\s*/, '') || 'regalo'}</em>}
                  </span>
                </div>
                {f.regalo && f.vigente && (
                  <div className="cm-acciones">
                    <form action={reenviarRegalo}>
                      <input type="hidden" name="id" value={f.user_id} />
                      <button className="btn ghost">Reenviar email</button>
                    </form>
                    <form action={quitarRegalo}>
                      <input type="hidden" name="id" value={f.user_id} />
                      <button className="btn ghost">Quitar regalo</button>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
