import 'server-only';
import { db } from '@/lib/server';
import { cobrosDe, type Cobro } from '@/lib/editor-venta';
import { liberarEquipo, marcarSugerencia, quitarRegalo, reenviarRegalo } from './acciones';
import BotonClave from './BotonClave';
import ExtenderLicencia from './ExtenderLicencia';
import { FormRegalo } from './FormRegalo';
import ComunidadAdmin, { pendientesComunidad } from './ComunidadAdmin';
import './after-raw.css';

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
const pesos = (n: number) => `$ ${n.toLocaleString('es-AR')}`;

type Lic = { user_id: string; estado: string; vence: string | null; nota: string | null; creado: string };
type Sub = { mp_preapproval_id: string; user_id: string; estado: string; proximo_cobro: string | null; creado: string };
type Equipo = { user_id: string; equipo: string; nombre: string; visto: string };
type Alta = { user_id: string; ip: string; creado: string };
type Sug = { id: number; email: string; texto: string; origen: string; leida: boolean; creado: string };

const ESTADO_SUB: Record<string, string> = {
  authorized: 'Suscripción al día',
  pending: 'Suscripción sin terminar',
  paused: 'Suscripción pausada',
  cancelled: 'Suscripción cancelada',
};
const ESTADO_COBRO: Record<string, string> = {
  approved: 'Cobrado',
  processed: 'Cobrado',
  rejected: 'Rechazado',
  recycling: 'Reintentando',
  scheduled: 'Programado',
  pending: 'Pendiente',
  in_process: 'Pendiente',
  refunded: 'Devuelto',
  cancelled: 'Cancelado',
};

/** Todas las cuentas de After RAW (no las de Fotos en vivo) */
async function usuariosAfterRaw(conLicencia: Set<string>, conSub: Set<string>) {
  const todos = [];
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) break;
    todos.push(...data.users);
    if (data.users.length < 1000) break;
  }
  return todos.filter((u) => conLicencia.has(u.id) || conSub.has(u.id) || u.user_metadata?.after_raw === true);
}

/** Admin de After RAW: inscriptos, pagos, sugerencias y regalos. Solo para admins: quien la muestra ya lo verificó. */
export default async function Licencias() {
  const sb = db();
  const [{ data: lics }, { data: subsData }, { data: sugsData }, { data: eqData }, { data: altasData }, porAprobar] = await Promise.all([
    sb.from('licencias').select('user_id,estado,vence,nota,creado').limit(5000),
    sb.from('editor_suscripciones').select('mp_preapproval_id,user_id,estado,proximo_cobro,creado').order('creado', { ascending: false }),
    sb.from('editor_sugerencias').select('id,email,texto,origen,leida,creado').order('creado', { ascending: false }).limit(200),
    sb.from('editor_equipos').select('user_id,equipo,nombre,visto').order('creado').limit(10000),
    sb.from('editor_altas').select('user_id,ip,creado').gte('creado', new Date(Date.now() - 60 * 86400000).toISOString()).limit(10000),
    pendientesComunidad(),
  ]);
  // Varias cuentas creadas desde la misma conexión (IP) en los últimos 60 días: solo un aviso
  const porIp = new Map<string, Alta[]>();
  for (const a of (altasData ?? []) as Alta[]) porIp.set(a.ip, [...(porIp.get(a.ip) ?? []), a]);
  const mismaIp = [...porIp.values()].filter((v) => v.length > 1);
  const equiposDe = new Map<string, Equipo[]>();
  for (const e of (eqData ?? []) as Equipo[]) equiposDe.set(e.user_id, [...(equiposDe.get(e.user_id) ?? []), e]);
  const licDe = new Map(((lics ?? []) as Lic[]).map((l) => [l.user_id, l]));
  const subs = (subsData ?? []) as Sub[];
  const subDe = new Map<string, Sub>();
  for (const s of subs) if (!subDe.has(s.user_id) || s.estado === 'authorized') subDe.set(s.user_id, s);
  const usuarios = await usuariosAfterRaw(new Set(licDe.keys()), new Set(subDe.keys()));
  const mails = new Map(usuarios.map((u) => [u.id, u.email ?? '']));

  // Cobros: se leen en Mercado Pago (acá no se guardan)
  let cobros: (Cobro & { email: string })[] = [];
  let errorCobros = false;
  try {
    const listas = await Promise.all(
      subs.map(async (s) => (await cobrosDe(s.mp_preapproval_id)).map((c) => ({ ...c, email: mails.get(s.user_id) || 'Cuenta borrada' }))),
    );
    cobros = listas.flat().sort((a, b) => b.fecha.localeCompare(a.fecha));
  } catch (e) {
    console.error('cobros after raw', e);
    errorCobros = true;
  }
  const cobrado = cobros.filter((c) => ESTADO_COBRO[c.estado] === 'Cobrado');
  const mes = new Date().toISOString().slice(0, 7);
  const esteMes = cobrado.filter((c) => c.fecha.startsWith(mes)).reduce((t, c) => t + c.monto, 0);
  const total = cobrado.reduce((t, c) => t + c.monto, 0);

  const ahora = Date.now();
  const filas = usuarios
    .map((u) => {
      const l = licDe.get(u.id);
      const s = subDe.get(u.id);
      const vigente = !!l && l.estado !== 'vencida' && (!l.vence || new Date(l.vence).getTime() > ahora);
      const regalo = !!l?.nota?.startsWith('Regalo') && l.nota !== 'Regalo quitado';
      const tipo = !l
        ? u.email_confirmed_at
          ? 'Todavía no abrió el programa'
          : 'Sin confirmar el email'
        : !vigente
          ? 'Vencida'
          : regalo
            ? 'Regalo'
            : l.nota === 'Cuenta del dueño (admin)'
              ? 'Dueño'
              : s?.estado === 'authorized' && l.estado !== 'prueba'
                ? 'Paga'
                : l.estado === 'prueba'
                  ? 'Prueba gratis'
                  : 'Activa';
      return { u, l, s, vigente, regalo, tipo, alta: u.created_at };
    })
    .sort((a, b) => b.alta.localeCompare(a.alta));
  const cuenta = (t: string) => filas.filter((f) => f.tipo === t).length;
  const sugs = (sugsData ?? []) as Sug[];
  const nuevas = sugs.filter((s) => !s.leida).length;

  return (
    <>
      <p className="ini-num">
        <span>
          <b>{filas.length}</b> inscriptos
        </span>
        <span>
          <b>{cuenta('Paga')}</b> pagan
        </span>
        <span>
          <b>{cuenta('Prueba gratis')}</b> en prueba
        </span>
        <span>
          <b>{cuenta('Regalo')}</b> de regalo
        </span>
        <span>
          <b>{pesos(esteMes)}</b> cobrado este mes
        </span>
      </p>

      <nav className="ar-saltos" aria-label="Secciones del admin">
        <a href="#inscriptos">Inscriptos</a>
        <a href="#pagos">Pagos</a>
        <a href="#sugerencias">Sugerencias{nuevas > 0 ? ` (${nuevas} nuevas)` : ''}</a>
        <a href="#comunidad">Comunidad{porAprobar > 0 ? ` (${porAprobar} para aprobar)` : ''}</a>
        <a href="#regalar">Regalar</a>
      </nav>

      <section id="inscriptos" className="pn-card cm-sec">
        <h2>Inscriptos</h2>
        <p className="cm-nota">
          Todos los que crearon una cuenta de After RAW, el más nuevo arriba. Si alguien se olvidó la contraseña, puede pedir una nueva en
          afterraw.app/clave, o se la mandás vos con «Mandar email de contraseña». Cada cuenta se usa en 2 computadoras como mucho: con
          «Liberar» cerrás la sesión en una para que pueda entrar desde otra.
        </p>
        {mismaIp.length > 0 && (
          <div className="ar-alerta">
            <b>Ojo: varias cuentas desde la misma conexión</b>
            <p>
              Estas cuentas se crearon desde la misma conexión a internet en los últimos 60 días. Puede ser alguien repitiendo la prueba
              gratis, o simplemente gente de la misma casa u oficina. Es solo un aviso: no se bloquea nada.
            </p>
            <ul>
              {mismaIp.map((v) => (
                <li key={v[0].ip}>{v.map((a) => mails.get(a.user_id) || 'Cuenta borrada').join(' · ')}</li>
              ))}
            </ul>
          </div>
        )}
        {filas.length === 0 ? (
          <p className="cm-nota">Todavía no se inscribió nadie.</p>
        ) : (
          <ul className="cm-lista">
            {filas.map(({ u, l, s, vigente, regalo, tipo, alta }) => (
              <li key={u.id}>
                <div className="cm-quien">
                  <b>{u.email}</b>
                  <span>
                    <em className={`cm-tag ar-tipo-${tipo === 'Paga' || tipo === 'Regalo' || tipo === 'Dueño' ? 'bien' : tipo === 'Vencida' || tipo === 'Sin confirmar el email' ? 'mal' : 'medio'}`}>{tipo}</em>
                    {l && vigente && (l.vence ? ` hasta el ${fecha(l.vence)}` : ' para siempre')}
                    {` · se inscribió el ${fecha(alta)}`}
                    {u.last_sign_in_at && ` · última vez el ${fecha(u.last_sign_in_at)}`}
                  </span>
                  {s && (
                    <span>
                      {ESTADO_SUB[s.estado] ?? s.estado}
                      {s.estado === 'authorized' && s.proximo_cobro && ` · próximo cobro el ${fecha(s.proximo_cobro)}`}
                    </span>
                  )}
                  {l?.nota && regalo && <span className="ar-nota">{l.nota}</span>}
                  {(equiposDe.get(u.id) ?? []).map((e) => (
                    <form key={e.equipo} action={liberarEquipo} className="ar-equipo">
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="equipo" value={e.equipo} />
                      <span>
                        Computadora: {e.nombre} · la usó por última vez el {fecha(e.visto)}
                      </span>
                      <button className="btn ghost">Liberar</button>
                    </form>
                  ))}
                </div>
                <div className="cm-acciones">
                  <BotonClave id={u.id} />
                  {(l || s) && !(l?.estado === 'activa' && l.vence === null && vigente) && (
                    <ExtenderLicencia id={u.id} sub={s?.estado === 'authorized' ? s.mp_preapproval_id : null} vence={l?.vence ?? null} />
                  )}
                  {regalo && vigente && (
                    <>
                      <form action={reenviarRegalo}>
                        <input type="hidden" name="id" value={u.id} />
                        <button className="btn ghost">Reenviar regalo</button>
                      </form>
                      <form action={quitarRegalo}>
                        <input type="hidden" name="id" value={u.id} />
                        <button className="btn ghost">Quitar regalo</button>
                      </form>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="pagos" className="pn-card cm-sec">
        <h2>Pagos</h2>
        <p className="cm-nota">
          Los cobros los hace Mercado Pago todos los meses. Acá ves cada cobro; la plata y los comprobantes están en tu cuenta de{' '}
          <a href="https://www.mercadopago.com.ar/activities" target="_blank" rel="noopener noreferrer">
            Mercado Pago › Actividad
          </a>
          . En total, desde el principio: <b>{pesos(total)}</b>.
        </p>
        {errorCobros ? (
          <p className="cm-nota">No pude leer los cobros de Mercado Pago ahora. Recargá la página en un rato.</p>
        ) : cobros.length === 0 ? (
          <p className="cm-nota">Todavía no hubo cobros. Los primeros llegan cuando termina la prueba gratis de alguien que se suscribió.</p>
        ) : (
          <ul className="cm-lista">
            {cobros.map((c) => (
              <li key={c.id}>
                <div className="cm-quien">
                  <b>{c.email}</b>
                  <span>
                    {c.fecha ? fecha(c.fecha) : 'Sin fecha'} · {pesos(c.monto)} · {ESTADO_COBRO[c.estado] ?? c.estado}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="sugerencias" className="pn-card cm-sec">
        <h2>Sugerencias</h2>
        <p className="cm-nota">
          Lo que mandan los usuarios desde afterraw.app/sugerencias o desde el menú del programa. También te llegan por email: si respondés ese
          email, le contestás directo a la persona.
        </p>
        {sugs.length === 0 ? (
          <p className="cm-nota">Todavía no llegó ninguna.</p>
        ) : (
          <ul className="cm-lista">
            {sugs.map((s) => (
              <li key={s.id} className={s.leida ? 'ar-leida' : undefined}>
                <div className="cm-quien">
                  <b>
                    <a href={`mailto:${s.email}`}>{s.email}</a>
                  </b>
                  <span>
                    {fecha(s.creado)} · desde {s.origen === 'plugin' ? 'el programa' : 'la web'}
                    {!s.leida && <em className="cm-tag ar-tipo-bien">Nueva</em>}
                  </span>
                  <p className="ar-sugerencia">{s.texto}</p>
                </div>
                <div className="cm-acciones">
                  <form action={marcarSugerencia}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="leida" value={s.leida ? '0' : '1'} />
                    <button className="btn ghost">{s.leida ? 'Marcar como nueva' : 'Marcar como leída'}</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ComunidadAdmin />

      <section id="regalar" className="pn-card cm-sec">
        <h2>Regalar After RAW</h2>
        <p className="cm-nota">
          Escribí el correo de la persona y elegí por cuánto tiempo. Si ya tenía tiempo pago o de regalo, se le suma. No se le cobra nada ni
          se le pide tarjeta.
        </p>
        <FormRegalo />
      </section>
    </>
  );
}
