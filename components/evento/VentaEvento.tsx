'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { guardarVenta } from '@/app/admin/actions';
import type { Precio, TipoLupa } from '@/lib/server';
import Difuminado from './Difuminado';

type Modo = 'ver' | 'libre' | 'venta';

const MODOS: { id: Modo; titulo: string; texto: string }[] = [
  { id: 'libre', titulo: 'Descarga libre', texto: 'Los invitados bajan las fotos gratis.' },
  { id: 'venta', titulo: 'Venta', texto: 'Ven las fotos con marca de agua y las compran.' },
  { id: 'ver', titulo: 'Solo ver', texto: 'Miran la galería, sin descargar.' },
];

const LUPAS: { id: TipoLupa; titulo: string; texto: string }[] = [
  { id: 'nitida', titulo: 'Lupa nítida', texto: 'Muestra la zona bajo el mouse o el dedo sin marca de agua, al mismo tamaño.' },
  { id: 'aumento', titulo: 'Lupa con aumento', texto: 'Agranda la zona bajo el mouse o el dedo, nítida y con tu marca de agua.' },
  { id: 'no', titulo: 'Sin lupa', texto: 'Ven solo la foto con marca de agua.' },
];

// Precios de partida para no arrancar de cero (el fotógrafo los cambia)
const SUGERIDO = { foto: 2500, paquetes: [{ cantidad: 5, precio: 10000 }, { cantidad: 10, precio: 17000 }], todas: 35000 };

export default function VentaEvento({
  eventId,
  modo: modoInicial,
  precios,
  tamanos,
  conFotos,
  mpConectado,
  admin,
  entrega,
  lupa: lupaInicial,
  suavizado: suavizadoGuardado,
  desactualizadas,
}: {
  eventId: string;
  modo: Modo;
  precios: Precio[];
  tamanos: string[];
  conFotos: boolean;
  mpConectado: boolean;
  admin: boolean;
  /** Pedido mínimo de copias y formas de entrega */
  entrega: { minimo: number | null; retiro: boolean; lugar: string | null; envio: number | null };
  /** Lupa del visor que ven los invitados */
  lupa: TipoLupa;
  /** Difuminado guardado y cuántas fotos ya subidas tienen otro */
  suavizado: number;
  desactualizadas: number;
}) {
  const [estado, accion, pending] = useActionState(guardarVenta.bind(null, eventId), null);
  const [modo, setModo] = useState<Modo>(modoInicial);
  const nuevo = precios.length === 0;
  const pFoto = precios.find((p) => p.tipo === 'foto')?.precio ?? (nuevo ? SUGERIDO.foto : 0);
  const [foto, setFoto] = useState(pFoto ? String(pFoto) : '');
  const [paquetes, setPaquetes] = useState(() => {
    const ps = precios.filter((p) => p.tipo === 'paquete').map((p) => ({ cantidad: String(p.cantidad), precio: String(p.precio) }));
    if (ps.length) return ps;
    return nuevo ? SUGERIDO.paquetes.map((p) => ({ cantidad: String(p.cantidad), precio: String(p.precio) })) : [];
  });
  const pTodas = precios.find((p) => p.tipo === 'todas')?.precio ?? (nuevo ? SUGERIDO.todas : 0);
  const [todas, setTodas] = useState(pTodas ? String(pTodas) : '');
  const [retiro, setRetiro] = useState(entrega.retiro);
  const [lupa, setLupa] = useState<TipoLupa>(lupaInicial);
  const [suavizado, setSuavizado] = useState(suavizadoGuardado);

  // Volver a armar las muestras ya subidas con el difuminado guardado, de a tandas
  const [dif, setDif] = useState<{ total: number; hechas: number; error?: string; listo?: boolean } | null>(null);
  const aplicando = !!dif && !dif.listo && !dif.error;
  const aplicarDifuminado = async () => {
    const total = desactualizadas;
    let restantes = total;
    setDif({ total, hechas: 0 });
    try {
      while (restantes > 0) {
        const r = await fetch(`/api/evento/${eventId}/difuminado`, { method: 'POST' });
        const j = (await r.json()) as { restantes?: number; trabada?: boolean; error?: string };
        if (!r.ok || j.trabada) throw new Error(j.error || 'Algunas fotos no se pudieron procesar.');
        restantes = j.restantes ?? 0;
        setDif({ total, hechas: Math.max(0, total - restantes) });
      }
      setDif({ total, hechas: total, listo: true });
    } catch (e) {
      setDif({ total, hechas: Math.max(0, total - restantes), error: `${(e as Error).message} Tocá el botón para seguir desde donde quedó.` });
    }
    router.refresh();
  };

  // Pasar a venta un evento que ya tiene fotos: se les pone la marca de agua de a tandas
  const router = useRouter();
  const [marca, setMarca] = useState<{ total: number; hechas: number; error?: string; listo?: boolean } | null>(null);
  useEffect(() => {
    const total = estado?.convertir;
    if (!total || pending) return;
    let seguir = true;
    setMarca({ total, hechas: 0 });
    (async () => {
      let restantes = total;
      while (seguir && restantes > 0) {
        try {
          const r = await fetch(`/api/evento/${eventId}/marca`, { method: 'POST' });
          const j = (await r.json()) as { restantes?: number; trabada?: boolean; error?: string };
          if (!r.ok || j.trabada) throw new Error(j.error || 'Algunas fotos no se pudieron procesar.');
          restantes = j.restantes ?? 0;
          setMarca({ total, hechas: total - restantes });
        } catch (e) {
          setMarca({ total, hechas: total - restantes, error: `${(e as Error).message} Tocá Guardar para seguir desde donde quedó.` });
          return;
        }
      }
      if (seguir) {
        setMarca({ total, hechas: total, listo: true });
        router.refresh();
      }
    })();
    return () => {
      seguir = false;
    };
  }, [estado, pending, eventId, router]);
  const convirtiendo = !!marca && !marca.listo && !marca.error;
  const conFotosLimpias = conFotos && modoInicial !== 'venta';
  const fotoN = parseInt(foto, 10) || 0;

  return (
    <form
      className="f vt"
      // Con onSubmit en vez de action, React no resetea el formulario al guardar: con action los botones
      // volvían a mostrar el modo con el que se abrió la página aunque se hubiera guardado otro
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        startTransition(() => accion(datos));
      }}
    >
      <div className="vt-modos" role="radiogroup" aria-label="Modo del evento">
        {MODOS.map((m) => {
          return (
            <label key={m.id} className={`vt-modo${modo === m.id ? ' on' : ''}`}>
              <input type="radio" name="modo" value={m.id} checked={modo === m.id} disabled={convirtiendo} onChange={() => setModo(m.id)} />
              <b>{m.titulo}</b>
              <span>{m.texto}</span>
            </label>
          );
        })}
      </div>

      {modo === 'venta' && conFotosLimpias && !marca?.listo && (
        <p className="vt-aviso" role="status">
          Al guardar, a las fotos que ya subiste se les pone la marca de agua (tarda unos minutos, no cierres esta página). Las limpias
          quedan guardadas para entregárselas a quien compre.
        </p>
      )}

      {modo === 'venta' && !mpConectado && (
        <p className="vt-aviso" role="status">
          {admin ? (
            'El dueño de este evento todavía no conectó Mercado Pago: los invitados ven los precios pero no pueden pagar.'
          ) : (
            <>
              Para cobrar, conectá tu cuenta de Mercado Pago en <a href="/panel/estudio#mercadopago" target="_blank" rel="noreferrer">Mi estudio ↗</a>. Mientras tanto los
              invitados ven los precios pero no pueden pagar.
            </>
          )}
        </p>
      )}

      {modo === 'venta' && (
        <div className="vt-precios">
          <div className="vt-fila">
            <div>
              <b>Foto digital</b>
              <span>Cada foto en alta, se descarga al pagar</span>
            </div>
            <PrecioInput name="precio_foto" value={foto} onChange={setFoto} />
          </div>

          <div className="vt-grupo">
            <div className="vt-grupo-cab">
              <div>
                <b>Paquetes</b>
                <span>Elegís cuántas fotos y el precio. El invitado arma el suyo.</span>
              </div>
              <button type="button" className="btn ghost vt-chico" onClick={() => setPaquetes((p) => [...p, { cantidad: '', precio: '' }])}>
                Agregar paquete
              </button>
            </div>
            {paquetes.map((p, i) => {
              const c = parseInt(p.cantidad, 10) || 0;
              const pr = parseInt(p.precio, 10) || 0;
              const ahorro = fotoN && c && pr ? Math.round((1 - pr / (fotoN * c)) * 100) : 0;
              return (
                <div className="vt-fila vt-paquete" key={i}>
                  <label className="vt-cant">
                    <input
                      type="number"
                      name="paquete_cant"
                      min={2}
                      max={500}
                      value={p.cantidad}
                      onChange={(e) => setPaquetes((ps) => ps.map((x, k) => (k === i ? { ...x, cantidad: e.target.value } : x)))}
                      aria-label="Cantidad de fotos del paquete"
                    />
                    <span>fotos</span>
                  </label>
                  {ahorro > 0 && <span className="vt-ahorro">{ahorro}% menos que sueltas</span>}
                  <PrecioInput
                    name="paquete_precio"
                    value={p.precio}
                    onChange={(v) => setPaquetes((ps) => ps.map((x, k) => (k === i ? { ...x, precio: v } : x)))}
                  />
                  <button type="button" className="vt-quitar" onClick={() => setPaquetes((ps) => ps.filter((_, k) => k !== i))} aria-label="Quitar paquete">
                    ✕
                  </button>
                </div>
              );
            })}
          </div>

          <div className="vt-fila">
            <div>
              <b>Todas las fotos</b>
              <span>Todo el evento por un precio fijo</span>
            </div>
            <PrecioInput name="precio_todas" value={todas} onChange={setTodas} />
          </div>

          <div className="vt-grupo">
            <div className="vt-grupo-cab">
              <div>
                <b>Copias impresas</b>
                <span>Precio por copia. Las imprimís y entregás vos. Dejá vacío lo que no ofrecés.</span>
              </div>
            </div>
            <div className="vt-copias">
              {tamanos.map((t) => {
                const pr = precios.find((p) => p.tipo === 'copia' && p.tamano === t)?.precio;
                return (
                  <label key={t} className="vt-copia">
                    <span>{t} cm</span>
                    <PrecioInput name={`copia_${t}`} defaultValue={pr ? String(pr) : ''} />
                  </label>
                );
              })}
            </div>

            <div className="vt-entrega">
              <label className="vt-minimo">
                <span>
                  <b>Pedido mínimo</b>
                  <small>Para que no te pidan una sola copia. Vacío = sin mínimo.</small>
                </span>
                <span className="vt-cant">
                  <input type="number" name="copias_minimo" min={2} max={500} defaultValue={entrega.minimo ?? ''} placeholder="—" aria-label="Mínimo de copias por pedido" />
                  <span>copias</span>
                </span>
              </label>

              <label className="vt-opc">
                <input type="checkbox" name="copias_retiro" checked={retiro} onChange={(e) => setRetiro(e.target.checked)} />
                <span>
                  <b>Retiro gratis</b>
                  <small>El invitado las busca. Indicá dónde y cuándo.</small>
                </span>
              </label>
              {retiro && (
                <input
                  type="text"
                  name="copias_retiro_lugar"
                  className="vt-lugar"
                  defaultValue={entrega.lugar ?? ''}
                  placeholder="Ej.: en el estudio, Av. Siempreviva 742, de lunes a viernes de 10 a 18"
                  maxLength={200}
                />
              )}

              <div className="vt-fila vt-envio">
                <div>
                  <b>Envío a domicilio</b>
                  <span>Se suma una vez por pedido. Vacío = no hacés envíos.</span>
                </div>
                <PrecioInput name="copias_envio" defaultValue={entrega.envio ? String(entrega.envio) : ''} />
              </div>
            </div>
          </div>

          <Difuminado
            valor={suavizado}
            disabled={aplicando || convirtiendo}
            onChange={(n) => {
              setSuavizado(n);
              setDif(null);
            }}
          />
          {modoInicial === 'venta' && conFotos && suavizado !== suavizadoGuardado && (
            <p className="vt-nota">Tocá Guardar: las fotos nuevas salen con este difuminado. Después podés aplicarlo a las que ya subiste.</p>
          )}
          {modoInicial === 'venta' && suavizado === suavizadoGuardado && (desactualizadas > 0 || dif) && (
            <div className="row">
              {(desactualizadas > 0 || aplicando) && !dif?.listo && (
                <button type="button" className="btn ghost" onClick={aplicarDifuminado} disabled={aplicando || pending}>
                  {aplicando ? 'Aplicando…' : `Aplicar a las fotos ya subidas (${desactualizadas})`}
                </button>
              )}
              {dif && !dif.error && (
                <span className="es-ok" role="status">
                  {dif.listo ? 'Listo: todas las fotos tienen el nuevo difuminado.' : `${dif.hechas} de ${dif.total} fotos. No cierres esta página.`}
                </span>
              )}
              {dif?.error && (
                <span className="err" role="alert">
                  {dif.error}
                </span>
              )}
            </div>
          )}

          <div className="vt-grupo">
            <div className="vt-grupo-cab">
              <div>
                <b>Lupa para revisar la foto</b>
                <span>Ayuda a que el invitado vea que la foto está nítida antes de comprarla.</span>
              </div>
            </div>
            <div className="vt-modos" role="radiogroup" aria-label="Lupa para revisar la foto">
              {LUPAS.map((l) => (
                <label key={l.id} className={`vt-modo${lupa === l.id ? ' on' : ''}`}>
                  <input type="radio" name="lupa" value={l.id} checked={lupa === l.id} onChange={() => setLupa(l.id)} />
                  <b>{l.titulo}</b>
                  <span>{l.texto}</span>
                </label>
              ))}
            </div>
          </div>

          <p className="vt-nota">
            Cobrás por Mercado Pago, directo en tu cuenta. Los invitados ven las fotos con marca de agua y, al pagar, las descargan en
            alta. {nuevo && 'Te dejamos precios de ejemplo: cambialos por los tuyos.'}
          </p>
        </div>
      )}

      <div className="row">
        <button className="btn" disabled={pending || convirtiendo || aplicando}>
          {pending ? 'Guardando…' : convirtiendo ? 'Poniendo marca de agua…' : 'Guardar'}
        </button>
        {estado?.ok && !pending && !marca && <span className="es-ok">Guardado</span>}
        {marca && !marca.error && (
          <span className="es-ok" role="status">
            {marca.listo ? 'Listo: el evento quedó en venta, con marca de agua.' : `Marca de agua: ${marca.hechas} de ${marca.total} fotos…`}
          </span>
        )}
        {marca?.error && (
          <span className="err" role="alert">
            {marca.error}
          </span>
        )}
        {estado?.error && (
          <span className="err" role="alert">
            {estado.error}
          </span>
        )}
      </div>
    </form>
  );
}

function PrecioInput({ name, value, defaultValue, onChange }: { name: string; value?: string; defaultValue?: string; onChange?: (v: string) => void }) {
  return (
    <span className="vt-precio">
      <span aria-hidden>$</span>
      <input
        type="text"
        inputMode="numeric"
        name={name}
        placeholder="—"
        {...(onChange ? { value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value.replace(/\D/g, '')) } : { defaultValue })}
        aria-label="Precio en pesos"
      />
    </span>
  );
}
