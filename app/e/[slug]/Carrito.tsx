'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import type { ClientPhoto, TipoLupa } from '@/lib/server';
import { cotizar, digitalesACobrar, pesos, totalCopias, type Copia, type EntregaCopias, type PrecioLista } from '@/lib/precios';
import { medidasPapel, validarEncuadre, type Encuadre } from '@/lib/encuadre';
import { iniciarCompra } from './comprar';
import { EditorEncuadre, VistaEncuadre } from './Encuadre';

export type VentaInfo = {
  precios: PrecioLista[];
  estudio: string;
  cobra: boolean;
  whatsapp: string | null;
  entrega: EntregaCopias;
  /** Lupa del visor que eligió el fotógrafo */
  lupa: TipoLupa;
};

/** Formas de entrega que ofrece el evento (si no configuró ninguna, se asume retiro). */
const formasEntrega = (e: EntregaCopias) => ({ retiro: e.retiro || !e.envio, envio: e.envio });

type Estado = { fotos: string[]; todas: boolean; copias: Copia[] };
const VACIO: Estado = { fotos: [], todas: false, copias: [] };

/** Copias guardadas en el navegador: se descarta un encuadre roto o viejo (la copia sigue, sin ajuste). */
const copiasGuardadas = (lista: unknown): Copia[] =>
  (Array.isArray(lista) ? lista : []).map((c: Copia) => {
    const e = validarEncuadre(c?.encuadre);
    return e && e !== 'invalido' ? { foto: c.foto, tamano: c.tamano, cant: c.cant, encuadre: e } : { foto: c.foto, tamano: c.tamano, cant: c.cant };
  });

/** Carrito del invitado. Se guarda en el navegador para no perderlo si recarga o vuelve más tarde. */
export function useCarrito(eventId: string, precios: PrecioLista[], entregaEv?: EntregaCopias) {
  const clave = `carrito-${eventId}`;
  const [c, setC] = useState<Estado>(VACIO);
  const formas = entregaEv ? formasEntrega(entregaEv) : { retiro: true, envio: null };
  // Si hay una sola forma de entrega, queda elegida
  const [entrega, setEntrega] = useState<'retiro' | 'envio' | null>(formas.retiro && !formas.envio ? 'retiro' : !formas.retiro && formas.envio ? 'envio' : null);
  const listo = useRef(false);

  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(clave) || 'null');
      if (g && Array.isArray(g.fotos)) setC({ fotos: g.fotos, todas: !!g.todas, copias: copiasGuardadas(g.copias) });
    } catch {}
    listo.current = true;
  }, [clave]);
  useEffect(() => {
    if (!listo.current) return;
    try {
      localStorage.setItem(clave, JSON.stringify(c));
    } catch {}
  }, [c, clave]);

  const sel = useMemo(() => new Set(c.fotos), [c.fotos]);
  const envio = entrega === 'envio' ? entregaEv?.envio ?? null : null;
  const cot = useMemo(() => cotizar(precios, digitalesACobrar(c.fotos, c.copias), c.copias, c.todas, envio), [precios, c, envio]);
  const nCopias = totalCopias(c.copias);
  const faltanCopias = c.copias.length && entregaEv?.minimo ? Math.max(0, entregaEv.minimo - nCopias) : 0;

  return {
    ...c,
    sel,
    cot,
    entrega,
    setEntrega,
    nCopias,
    faltanCopias,
    vacio: !c.todas && !c.fotos.length && !c.copias.length,
    alternar: (id: string) =>
      setC((s) =>
        s.fotos.includes(id)
          ? { ...s, fotos: s.fotos.filter((x) => x !== id), copias: s.copias.filter((x) => x.foto !== id) }
          : { ...s, fotos: [...s.fotos, id] }
      ),
    setTodas: (todas: boolean) => setC((s) => ({ ...s, todas })),
    setCopia: (foto: string, tamano: string | null, cant = 1) =>
      setC((s) => {
        const antes = s.copias.find((x) => x.foto === foto);
        const resto = s.copias.filter((x) => x.foto !== foto);
        // El encuadre se conserva si solo cambia la cantidad; con otro tamaño cambia la proporción del papel
        const encuadre = antes?.encuadre && antes.tamano === tamano ? antes.encuadre : undefined;
        return { ...s, copias: tamano ? [...resto, { foto, tamano, cant, ...(encuadre ? { encuadre } : {}) }] : resto };
      }),
    setEncuadre: (foto: string, encuadre: Encuadre | null) =>
      setC((s) => ({
        ...s,
        copias: s.copias.map((x) => (x.foto !== foto ? x : encuadre ? { ...x, encuadre } : { foto: x.foto, tamano: x.tamano, cant: x.cant })),
      })),
    quitarNoDisponibles: (existe: (id: string) => boolean) =>
      setC((s) => ({ ...s, fotos: s.fotos.filter(existe), copias: s.copias.filter((x) => existe(x.foto)) })),
    vaciar: () => setC(VACIO),
  };
}

export type Carrito = ReturnType<typeof useCarrito>;

const precioDe = (precios: PrecioLista[], tipo: PrecioLista['tipo']) => precios.find((p) => p.tipo === tipo)?.precio ?? null;

/** Franja bajo el título: qué se vende y a cuánto. */
export function VentaCabecera({ venta, total, carrito, abrir }: { venta: VentaInfo; total: number; carrito: Carrito; abrir: () => void }) {
  const foto = precioDe(venta.precios, 'foto');
  const todas = precioDe(venta.precios, 'todas');
  const paquetes = venta.precios.filter((p) => p.tipo === 'paquete');
  const copias = venta.precios.some((p) => p.tipo === 'copia');
  return (
    <div className="vc">
      <p className="vc-tit">Fotos a la venta</p>
      <ul className="vc-precios">
        {foto !== null && (
          <li>
            Foto digital <b>{pesos(foto)}</b>
          </li>
        )}
        {paquetes.map((p) => (
          <li key={p.cantidad}>
            {p.cantidad} fotos <b>{pesos(p.precio)}</b>
          </li>
        ))}
        {todas !== null && (
          <li>
            Todas ({total}) <b>{pesos(todas)}</b>
          </li>
        )}
        {copias && <li>Copias impresas{venta.entrega.minimo ? ` (mín. ${venta.entrega.minimo})` : ''}</li>}
      </ul>
      {venta.cobra ? (
        <p className="vc-ayuda">
          Tocá <span className="vc-mas" aria-hidden>+</span> en las fotos que quieras. Las ves con marca de agua; al pagar las descargás en alta, sin marca.
        </p>
      ) : (
        <p className="vc-ayuda">La compra online todavía no está habilitada. Escribile a {venta.estudio} para comprar.</p>
      )}
      {venta.cobra && todas !== null && !carrito.todas && (
        <button
          className="vc-todas"
          onClick={() => {
            carrito.setTodas(true);
            abrir();
          }}
        >
          Quiero todas las fotos · {pesos(todas)}
        </button>
      )}
    </div>
  );
}

/** Botón «Agregar» / «En el carrito» sobre cada miniatura: dice qué hace, no solo un ícono. */
export function MarcaTile({ elegida, onClick }: { elegida: boolean; onClick: () => void }) {
  return (
    <button
      className={`vc-marca${elegida ? ' on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-pressed={elegida}
      aria-label={elegida ? 'En el carrito. Tocá para quitarla' : 'Agregar al carrito'}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {elegida ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 5v14M5 12h14" />}
      </svg>
      <span>{elegida ? 'En el carrito' : 'Agregar'}</span>
    </button>
  );
}

/** Barra fija abajo con el resumen: aparece cuando hay algo en el carrito. */
export function BarraCarrito({ carrito, abrir }: { carrito: Carrito; abrir: () => void }) {
  const n = carrito.todas ? null : carrito.fotos.length;
  return (
    <div className={`vc-barra${carrito.vacio ? '' : ' show'}`} aria-hidden={carrito.vacio}>
      <button onClick={abrir} tabIndex={carrito.vacio ? -1 : 0}>
        <span className="vc-barra-n">{carrito.todas ? 'Todas las fotos' : `${n} ${n === 1 ? 'foto' : 'fotos'}`}</span>
        <span className="vc-barra-t">{pesos(carrito.cot.total)}</span>
        <span className="vc-barra-v">Ver carrito</span>
      </button>
    </div>
  );
}

/** Panel del carrito: fotos, copias, resumen, datos y pago. Hoja inferior en celular, lateral en compu. */
export function PanelCarrito({
  slug,
  venta,
  carrito,
  fotos,
  total,
  cerrar,
}: {
  slug: string;
  venta: VentaInfo;
  carrito: Carrito;
  fotos: Map<string, ClientPhoto>;
  total: number;
  cerrar: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [saliendo, setSaliendo] = useState(false);
  /** Foto cuya copia se está encuadrando (editor abierto). */
  const [editando, setEditando] = useState<string | null>(null);
  const tamanos = venta.precios.filter((p) => p.tipo === 'copia');
  const todasPrecio = precioDe(venta.precios, 'todas');
  const { cot } = carrito;

  // El botón «atrás» del celular cierra el panel
  useEffect(() => {
    history.pushState({ carrito: true }, '');
    const onPop = () => cerrar();
    window.addEventListener('popstate', onPop);
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && history.back();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [cerrar]);

  const salir = () => {
    setSaliendo(true);
    setTimeout(() => history.back(), 180);
  };

  const pagar = (f: FormData) => {
    setError(null);
    start(async () => {
      const r = await iniciarCompra({
        slug,
        fotos: carrito.todas ? [] : carrito.fotos,
        todas: carrito.todas,
        copias: carrito.copias,
        nombre: String(f.get('nombre') || ''),
        email: String(f.get('email') || ''),
        whatsapp: String(f.get('whatsapp') || ''),
        entrega: carrito.copias.length ? carrito.entrega : null,
        direccion: String(f.get('direccion') || ''),
      });
      if (r.url) window.location.href = r.url;
      else setError(r.error);
    });
  };

  const lista = carrito.fotos.map((id) => fotos.get(id)).filter((p): p is ClientPhoto => !!p);
  const hayCopias = carrito.copias.length > 0;
  const formas = formasEntrega(venta.entrega);
  const falta = hayCopias && (carrito.faltanCopias > 0 || !carrito.entrega);

  return (
    <div className={`vc-capa${saliendo ? ' sale' : ''}`} onClick={salir}>
      <aside className="vc-panel" role="dialog" aria-modal="true" aria-label="Carrito" onClick={(e) => e.stopPropagation()}>
        <div className="vc-panel-cab">
          <h2>Tu compra</h2>
          <button className="vc-cerrar" onClick={salir} aria-label="Cerrar">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="vc-cuerpo">
          {todasPrecio !== null && (
            <label className={`vc-opcion${carrito.todas ? ' on' : ''}`}>
              <input type="checkbox" checked={carrito.todas} onChange={(e) => carrito.setTodas(e.target.checked)} />
              <span>
                <b>Todas las fotos del evento</b>
                <small>
                  Las {total} fotos, y las que se sumen, por {pesos(todasPrecio)}
                </small>
              </span>
            </label>
          )}

          {!carrito.todas && cot.sugerirTodas !== null && (
            <button className="vc-sugerencia" onClick={() => carrito.setTodas(true)}>
              Por <b>{pesos(cot.sugerirTodas)}</b> más te llevás las {total} fotos
            </button>
          )}

          {lista.length > 0 && (
            <ul className="vc-fotos">
              {lista.map((p) => {
                const copia = carrito.copias.find((x) => x.foto === p.id);
                return (
                  <li key={p.id}>
                    <img src={p.thumb} alt="" style={{ background: p.color }} />
                    <div className="vc-foto-info">
                      <span>{carrito.todas ? 'Incluida' : copia ? 'Foto digital de regalo con la copia' : 'Foto digital'}</span>
                      {tamanos.length > 0 && (
                        <div className="vc-copia">
                          <select
                            value={copia?.tamano ?? ''}
                            onChange={(e) => carrito.setCopia(p.id, e.target.value || null, copia?.cant ?? 1)}
                            aria-label="Copia impresa"
                          >
                            <option value="">Sin copia impresa</option>
                            {tamanos.map((t) => (
                              <option key={t.tamano} value={t.tamano!}>
                                Copia {t.tamano} · {pesos(t.precio)}
                              </option>
                            ))}
                          </select>
                          {copia && (
                            <span className="vc-cant">
                              <button onClick={() => carrito.setCopia(p.id, copia.tamano, Math.max(1, copia.cant - 1))} aria-label="Una copia menos">
                                −
                              </button>
                              <span>{copia.cant}</span>
                              <button onClick={() => carrito.setCopia(p.id, copia.tamano, Math.min(20, copia.cant + 1))} aria-label="Una copia más">
                                +
                              </button>
                            </span>
                          )}
                        </div>
                      )}
                      {copia && medidasPapel(copia.tamano) && (
                        <div className="enc-linea">
                          {copia.encuadre && (
                            <button className="enc-vista-btn" onClick={() => setEditando(p.id)} aria-label="Cambiar el encuadre">
                              <VistaEncuadre src={p.thumb} e={copia.encuadre} w={p.w} h={p.h} alto={44} />
                            </button>
                          )}
                          <span className={`enc-estado${copia.encuadre?.aceptaRiesgo ? ' riesgo' : ''}`}>
                            {copia.encuadre
                              ? `${copia.encuadre.aceptaRiesgo ? 'Más zoom del recomendado' : 'Encuadre ajustado'}${copia.encuadre.byn ? ' · Blanco y negro' : ''}`
                              : 'Encuadre automático · Color'}
                          </span>
                          <button className="enc-ajustar" onClick={() => setEditando(p.id)}>
                            {copia.encuadre ? 'Cambiar' : 'Ajustar encuadre / B&N'}
                          </button>
                        </div>
                      )}
                    </div>
                    <button className="vc-quitar" onClick={() => carrito.alternar(p.id)} aria-label="Quitar">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {!lista.length && !carrito.todas && <p className="vc-vacio">Todavía no elegiste fotos. Tocá + en las que te gusten.</p>}
          {carrito.todas && tamanos.length > 0 && !lista.length && (
            <p className="vc-nota">¿Querés copias impresas? Marcá las fotos con + y elegí el tamaño acá.</p>
          )}

          {!carrito.vacio && (
            <>
              {hayCopias && (
                <div className="vc-entrega">
                  <p className="vc-entrega-tit">
                    Copias impresas · {carrito.nCopias} {carrito.nCopias === 1 ? 'copia' : 'copias'}
                  </p>
                  {carrito.faltanCopias > 0 && (
                    <p className="vc-minimo" role="status">
                      El pedido mínimo es de {venta.entrega.minimo} copias: sumá {carrito.faltanCopias} más (podés subir la cantidad de una foto) o sacá las copias.
                    </p>
                  )}
                  {formas.retiro && (
                    <label className={`vc-opcion${carrito.entrega === 'retiro' ? ' on' : ''}`}>
                      <input type="radio" name="entrega_sel" checked={carrito.entrega === 'retiro'} onChange={() => carrito.setEntrega('retiro')} />
                      <span>
                        <b>Retiro gratis</b>
                        <small>{venta.entrega.lugar || `Coordinás con ${venta.estudio} dónde retirarlas.`}</small>
                      </span>
                    </label>
                  )}
                  {formas.envio && (
                    <label className={`vc-opcion${carrito.entrega === 'envio' ? ' on' : ''}`}>
                      <input type="radio" name="entrega_sel" checked={carrito.entrega === 'envio'} onChange={() => carrito.setEntrega('envio')} />
                      <span>
                        <b>Envío a domicilio · {pesos(formas.envio)}</b>
                        <small>Se suma una vez al total.</small>
                      </span>
                    </label>
                  )}
                </div>
              )}

              <dl className="vc-resumen">
                {cot.lineas.map((l) => (
                  <div key={l.titulo}>
                    <dt>
                      {l.cantidad > 1 ? `${l.cantidad} × ` : ''}
                      {l.titulo}
                    </dt>
                    <dd>{pesos(l.cantidad * l.unitario)}</dd>
                  </div>
                ))}
                {cot.ahorro > 0 && (
                  <div className="vc-ahorro">
                    <dt>Ahorrás</dt>
                    <dd>{pesos(cot.ahorro)}</dd>
                  </div>
                )}
                <div className="vc-total">
                  <dt>Total</dt>
                  <dd>{pesos(cot.total)}</dd>
                </div>
              </dl>

              {venta.cobra ? (
                <form className="vc-form" action={pagar}>
                  <input name="nombre" placeholder="Tu nombre" autoComplete="name" required maxLength={80} />
                  <input name="email" type="email" placeholder="Tu mail (ahí te llegan las fotos)" autoComplete="email" required maxLength={120} />
                  {hayCopias && carrito.entrega === 'envio' && (
                    <input name="direccion" placeholder="Dirección de envío (calle, número, localidad)" autoComplete="street-address" required maxLength={300} />
                  )}
                  <input
                    name="whatsapp"
                    type="tel"
                    placeholder={hayCopias ? 'WhatsApp (para coordinar las copias)' : 'WhatsApp (opcional)'}
                    autoComplete="tel"
                    required={hayCopias}
                    maxLength={30}
                  />
                  {error && (
                    <p className="vc-error" role="alert">
                      {error}
                    </p>
                  )}
                  <button className="vc-pagar" disabled={pending || falta}>
                    {pending
                      ? 'Abriendo Mercado Pago…'
                      : hayCopias && carrito.faltanCopias > 0
                        ? `Faltan ${carrito.faltanCopias} ${carrito.faltanCopias === 1 ? 'copia' : 'copias'} para el mínimo`
                        : hayCopias && !carrito.entrega
                          ? 'Elegí cómo recibir las copias'
                          : `Pagar ${pesos(cot.total)}`}
                  </button>
                  <p className="vc-nota">
                    Pagás con Mercado Pago a {venta.estudio}. Al terminar, descargás las fotos en alta y te llega el link por mail.
                    {hayCopias && ' Las copias impresas las coordina el fotógrafo con vos.'}
                  </p>
                </form>
              ) : (
                <p className="vc-nota">La compra online todavía no está habilitada. Escribile a {venta.estudio} para comprar.</p>
              )}
            </>
          )}
        </div>
      </aside>
      {editando &&
        (() => {
          const p = fotos.get(editando);
          const copia = carrito.copias.find((x) => x.foto === editando);
          if (!p || !copia) return null;
          return (
            <EditorEncuadre
              src={p.web}
              tamano={copia.tamano}
              inicial={copia.encuadre ?? null}
              cerrar={(r) => {
                if (r !== undefined) carrito.setEncuadre(editando, r);
                setEditando(null);
              }}
            />
          );
        })()}
    </div>
  );
}

/** Botón del visor para agregar o quitar la foto que se está mirando. */
export function BotonVisor({ elegida, precio, onClick }: { elegida: boolean; precio: number | null; onClick: () => void }) {
  return (
    <button className={`lb-btn${elegida ? '' : ' main'}`} onClick={onClick}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {elegida ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M12 5v14M5 12h14" />}
      </svg>
      {elegida ? 'En el carrito' : precio !== null ? `Agregar · ${pesos(precio)}` : 'Agregar'}
    </button>
  );
}
