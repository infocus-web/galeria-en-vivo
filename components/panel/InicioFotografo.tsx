import Link from 'next/link';
import type { Fotografo } from '@/lib/acceso';
import { datosInicio, type EventoInicio, type Paso } from '@/lib/inicio';
import { publicUrl } from '@/lib/server';
import NewEventForm from '@/app/admin/NewEventForm';
import { CopiarLink, DialogoNuevo, IrANuevo } from './AccionesInicio';
import { DEMO_URL } from '@/lib/demo';

const fmt = (n: number) => n.toLocaleString('es-AR');
const MODO = { venta: 'Venta', libre: 'Descarga libre', ver: 'Solo ver' } as const;

function saludo() {
  const h = Number(new Date().toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false }));
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}

/**
 * Inicio del panel del fotógrafo. Lo usa /panel y, en modo «vista», /admin/fotografos/<id>/ver
 * (el admin ve exactamente lo mismo, sin formularios y con los eventos abriendo en el admin).
 * Armado al estilo apple.com: saludo grande y centrado, cifras grandes sin cajas, las fotos de los
 * eventos como protagonistas y «Nuevo evento» en un diálogo que abre el botón azul.
 */
export default async function InicioFotografo({ f, vista = false }: { f: Fotografo; vista?: boolean }) {
  const aprobado = f.estado === 'aprobado';
  const { eventos, numeros, pasos, mpConectado } = await datosInicio(f);
  // Conectar Mercado Pago es obligatorio para crear eventos
  const puedeCrear = aprobado && mpConectado;
  const hechos = pasos.filter((p) => p.hecho).length;
  const siguiente = pasos.find((p) => !p.hecho)?.id;
  const hrefEvento = (id: string) => `/panel/eventos/${id}`;

  return (
    <main className="pn ini ap" data-theme="oscuro">
      {vista && (
        <p className="ini-vista" role="status">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          <span>
            Estás viendo el panel de <b>{f.nombre}</b> tal como lo ve. Los formularios están ocultos.
          </span>
          <Link href="/panel/plataforma">Volver a Fotógrafos</Link>
        </p>
      )}

      <header className="ap-hero">
        <span className="ap-logo" style={f.color_marca ? ({ '--marca': f.color_marca } as React.CSSProperties) : undefined}>
          {f.logo_path ? <img src={publicUrl(f.logo_path)} alt="" /> : f.nombre.slice(0, 1).toUpperCase()}
        </span>
        <h1>
          {saludo()}, <span>{f.nombre}.</span>
        </h1>
        <p className="ap-hero-sub">
          {aprobado
            ? eventos.length
              ? 'Esto es lo que está pasando con tus galerías.'
              : 'Tu cuenta está lista. Armemos tu primera galería.'
            : f.estado === 'pendiente'
              ? 'Tu cuenta todavía no está habilitada.'
              : 'Tu cuenta está suspendida.'}
        </p>
        <div className="ap-hero-acc">
          {puedeCrear && !vista && (
            <IrANuevo className="btn ap-btn-grande">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M12 5v14M5 12h14" />
              </svg>
              Nuevo evento
            </IrANuevo>
          )}
          <a className="ap-link" href={DEMO_URL} target="_blank" rel="noreferrer">
            Ver una galería de ejemplo <span aria-hidden>›</span>
          </a>
        </div>
      </header>

      {f.estado === 'pendiente' && (
        <section className="pn-aviso ap-angosto" role="status">
          <h3>Tu cuenta todavía no está habilitada</h3>
          <p>
            Escribinos desde Ayuda y la revisamos. Mientras tanto, completá{' '}
            <Link href="/panel/estudio">tu estudio</Link>: nombre, logo y WhatsApp aparecen en las galerías de tus invitados.
          </p>
        </section>
      )}
      {f.estado === 'suspendido' && (
        <section className="pn-aviso malo ap-angosto" role="status">
          <h3>Tu cuenta está suspendida</h3>
          <p>No podés crear ni editar eventos. Escribinos para resolverlo.</p>
        </section>
      )}

      {aprobado && !mpConectado && (
        <section className="pn-aviso ap-angosto" role="status">
          <h3>Conectá tu Mercado Pago para empezar</h3>
          <p>
            Es obligatorio para crear eventos, aunque no vayas a vender fotos. Es un botón: entrás a Mercado Pago y autorizás.
          </p>
          {!vista && (
            <div className="row" style={{ marginTop: 12 }}>
              <a className="btn" href="/api/mp/conectar">
                Conectar Mercado Pago
              </a>
            </div>
          )}
        </section>
      )}

      {aprobado && (
        <dl className="ap-cifras" aria-label="Resumen">
          <div>
            <dt>{numeros.eventos === 1 ? 'Evento' : 'Eventos'}</dt>
            <dd>{fmt(numeros.eventos)}</dd>
          </div>
          <div>
            <dt>{numeros.fotos === 1 ? 'Foto publicada' : 'Fotos publicadas'}</dt>
            <dd>{fmt(numeros.fotos)}</dd>
          </div>
          <div>
            <dt>
              Vendido este mes
              {numeros.comprasMes > 0 && ` · ${numeros.comprasMes} ${numeros.comprasMes === 1 ? 'compra' : 'compras'}`}
            </dt>
            <dd>${fmt(numeros.vendidoMes)}</dd>
          </div>
          {numeros.pedidos > 0 && (
            <div className="ap-cifra-alerta">
              <dt>{numeros.pedidos === 1 ? 'Pedido para imprimir' : 'Pedidos para imprimir'}</dt>
              <dd>
                <Link href="/panel/pedidos">{numeros.pedidos}</Link>
              </dd>
            </div>
          )}
        </dl>
      )}

      {aprobado && hechos < pasos.length && (
        <section className="ini-pasos ap-angosto" aria-labelledby="pasos-tit">
          <div className="ini-pasos-cab">
            <h2 id="pasos-tit">Primeros pasos</h2>
            <span className="ini-pasos-cuenta">
              {hechos} de {pasos.length} listos
            </span>
          </div>
          <div className="ini-barra" role="progressbar" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={hechos}>
            <span style={{ '--p': hechos / pasos.length } as React.CSSProperties} />
          </div>
          <ol className="ini-pasos-lista">
            {pasos.map((p, i) => (
              <li key={p.id} className={`ini-paso${p.hecho ? ' hecho' : ''}${p.id === siguiente ? ' sigue' : ''}`}>
                <PasoLink p={p} vista={vista} puedeCrear={puedeCrear}>
                  <span className="ini-paso-marca" aria-hidden>
                    {p.hecho ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="ini-paso-txt">
                    <b>{p.titulo}</b>
                    <small>{p.hecho ? 'Listo' : p.detalle}</small>
                  </span>
                  {!p.hecho && p.id === siguiente && <span className="ini-paso-ir">{p.accion} →</span>}
                </PasoLink>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="ap-eventos" aria-labelledby="ev-tit">
        <div className="ap-sec-cab">
          <h2 id="ev-tit">Tus eventos.</h2>
          {eventos.length > 0 && (
            <Link className="ap-link" href="/panel/eventos">
              Ver todos <span aria-hidden>›</span>
            </Link>
          )}
        </div>
        {eventos.length === 0 ? (
          <div className="ini-vacio ap-angosto">
            <div className="ini-vacio-fotos" aria-hidden>
              <span />
              <span />
              <span />
            </div>
            <h3>Tu primera galería en vivo</h3>
            <p>
              Creás el evento, imprimís el QR y, mientras sacás fotos, los invitados las ven aparecer en el celular. Si querés, también
              las venden.
            </p>
            <div className="row">
              {puedeCrear && !vista && <IrANuevo className="btn">Crear mi primer evento</IrANuevo>}
              <a className="btn ghost" href={DEMO_URL} target="_blank" rel="noreferrer">
                Ver una galería de ejemplo ↗
              </a>
            </div>
          </div>
        ) : (
          <div className="ini-grilla ap-grilla">
            {eventos.slice(0, 6).map((e) => (
              <TarjetaEvento key={e.id} e={e} href={hrefEvento(e.id)} />
            ))}
          </div>
        )}
      </section>

      <section className="ap-funciona" aria-labelledby="ayuda-tit">
        <h2 id="ayuda-tit">Cómo funciona.</h2>
        <ol>
          <li>
            <Icono d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" />
            <b>Imprimí el QR</b>
            <span>Ponelo en las mesas o en la entrada del evento.</span>
          </li>
          <li>
            <Icono d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
            <b>Subí mientras sacás</b>
            <span>Elegí la carpeta donde exportás y cada foto aparece sola.</span>
          </li>
          <li>
            <Icono d="M3 7h18v10H3zM3 10h18M7 14h3" />
            <b>Vendé si querés</b>
            <span>Marca de agua, carrito y cobro por Mercado Pago, directo a tu cuenta.</span>
          </li>
        </ol>
        <p className="ap-funciona-pie">
          <Link className="ap-link" href="/panel/ayuda">
            Ver la ayuda <span aria-hidden>›</span>
          </Link>
          <a className="ap-link" href="mailto:alderpol@gmail.com?subject=Consulta%20Fotos%20en%20vivo">
            Escribinos <span aria-hidden>›</span>
          </a>
        </p>
      </section>

      {puedeCrear && !vista && (
        <DialogoNuevo>
          <NewEventForm desde="panel" />
        </DialogoNuevo>
      )}
    </main>
  );
}

function PasoLink({ p, vista, puedeCrear, children }: { p: Paso; vista: boolean; puedeCrear: boolean; children: React.ReactNode }) {
  if (vista || p.hecho || (p.href === '#nuevo-evento' && !puedeCrear)) return <div className="ini-paso-in">{children}</div>;
  if (p.href === '#nuevo-evento') return <IrANuevo className="ini-paso-in">{children}</IrANuevo>;
  return (
    <Link className="ini-paso-in" href={p.href}>
      {children}
    </Link>
  );
}

function Icono({ d }: { d: string }) {
  return (
    <span className="ini-ico" aria-hidden>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </span>
  );
}

export function TarjetaEvento({ e, href }: { e: EventoInicio; href: string }) {
  const st = e.estado;
  const vence =
    st.estado === 'archivado'
      ? { txt: 'Borrado', cls: 'malo' }
      : st.estado === 'vencido'
        ? { txt: `Vencido · se borra en ${st.diasBorrado} d`, cls: 'malo' }
        : { txt: `Vence en ${st.dias} d`, cls: st.estado === 'por_vencer' ? 'aviso' : '' };
  return (
    <article className="ini-ev">
      <div className="ini-ev-foto">
        {e.portada ? (
          <img src={e.portada} alt="" loading="lazy" />
        ) : (
          <span className="ini-ev-sin">
            <b>{e.nombre.slice(0, 1).toUpperCase()}</b>
            <small>Sin fotos todavía</small>
          </span>
        )}
        <span className={`ini-ev-chip${e.visible ? ' on' : ''}`}>
          {e.visible && <i aria-hidden />}
          {e.visible ? 'Visible' : 'Oculta'}
        </span>
        <span className="ini-ev-modo">{MODO[e.modo]}</span>
      </div>
      <div className="ini-ev-txt">
        <h3>
          <Link href={href} className="ini-ev-link">
            {e.nombre}
          </Link>
        </h3>
        {e.subtitulo && <p className="ini-ev-subt">{e.subtitulo}</p>}
        <p className="ini-ev-meta">
          <span>
            {fmt(e.fotos)} {e.fotos === 1 ? 'foto' : 'fotos'}
          </span>
          <span className={vence.cls}>{vence.txt}</span>
          {e.pedidos > 0 && (
            <span className="aviso">
              {e.pedidos} {e.pedidos === 1 ? 'pedido' : 'pedidos'}
            </span>
          )}
        </p>
      </div>
      <div className="ini-ev-acc">
        <CopiarLink link={e.link} />
        <a className="ini-mini" href={e.link} target="_blank" rel="noreferrer">
          Ver galería ↗
        </a>
      </div>
    </article>
  );
}
