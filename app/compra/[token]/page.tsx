import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { origen } from '@/lib/mp';
import { pesos } from '@/lib/precios';
import { BUCKET_VENTAS, db, publicUrl, type EventRow } from '@/lib/server';
import { FOTOS_POR_ZIP, confirmarVenta, fotosDeVenta, ventaPorToken } from '@/lib/ventas';
import { Esperar, VaciarCarrito } from './Esperar';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Tu compra', robots: { index: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ payment_id?: string; collection_id?: string }> };

export default async function Compra({ params, searchParams }: Props) {
  const [{ token }, q] = await Promise.all([params, searchParams]);
  let v = await ventaPorToken(token);
  if (!v) notFound();

  // Al volver de Mercado Pago (o mientras espera) se consulta el pago directamente, sin depender del aviso
  if (v.estado === 'pendiente') {
    const pid = q.payment_id || q.collection_id;
    v = (await confirmarVenta(v.id, await origen(), pid && /^\d+$/.test(pid) ? pid : null).catch(() => null)) ?? v;
  }

  const sb = db();
  const [{ data: evData }, { data: f }] = await Promise.all([
    sb.from('gv_events').select('slug,name,theme,logo_path,copias_retiro_lugar').eq('id', v.event_id).maybeSingle(),
    v.fotografo_id ? sb.from('fotografos').select('nombre,whatsapp').eq('id', v.fotografo_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const ev = evData as Pick<EventRow, 'slug' | 'name' | 'theme' | 'logo_path' | 'copias_retiro_lugar'> | null;
  const estudio = (f?.nombre as string) || 'el fotógrafo';
  const wa = ((f?.whatsapp as string | null) || '').replace(/\D/g, '');
  const waLink = wa ? `https://wa.me/${wa.startsWith('54') ? wa : `549${wa.replace(/^0/, '')}`}` : null;

  const fotos: { id: string; thumb: string; url: string; w: number; h: number }[] = [];
  if (v.estado === 'aprobado') {
    const lista = await fotosDeVenta(v);
    for (let i = 0; i < lista.length; i += 500) {
      const parte = lista.slice(i, i + 500);
      const { data } = await sb.storage.from(BUCKET_VENTAS).createSignedUrls(
        parte.map((x) => x.hd_path),
        60 * 60 * 24,
        { download: true }
      );
      parte.forEach((x, k) => {
        const url = data?.[k]?.signedUrl;
        if (url) fotos.push({ id: x.id, thumb: publicUrl(x.thumb_path), url, w: x.width, h: x.height });
      });
    }
  }
  const partes = Math.ceil(fotos.length / FOTOS_POR_ZIP);
  const copias = v.copias.reduce((s, c) => s + c.cant, 0);
  const nombre = v.comprador_nombre.split(' ')[0];

  return (
    <main className="g-wrap cp" data-theme={ev?.theme ?? 'oscuro'}>
      <header className="cp-cab">
        {ev?.logo_path && <img className="g-logo" src={publicUrl(ev.logo_path)} alt="" />}
        <p className="vc-tit">{estudio}</p>
        <h1 className="cp-titulo">{ev?.name ?? 'Tu compra'}</h1>
      </header>

      {v.estado === 'aprobado' && (
        <section className="cp-caja">
          <VaciarCarrito eventId={v.event_id} />
          <span className="cp-sello ok" aria-hidden>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <h2>¡Gracias, {nombre}!</h2>
          <p className="cp-texto">
            {fotos.length > 0
              ? `${fotos.length === 1 ? 'Tu foto está lista' : `Tus ${fotos.length} fotos están listas`} en alta, sin marca de agua. También te mandamos este link a ${v.comprador_email}.`
              : `Tu pago está confirmado. Te mandamos el detalle a ${v.comprador_email}.`}
          </p>
          {fotos.length > 0 && (
            <div className="cp-zip">
              {Array.from({ length: partes }, (_, i) => (
                <a key={i} className="vc-pagar cp-boton" href={`/api/compra/${v.token}/zip${partes > 1 ? `?parte=${i + 1}` : ''}`}>
                  {partes > 1 ? `Descargar parte ${i + 1} de ${partes} (ZIP)` : fotos.length === 1 ? 'Descargar la foto (ZIP)' : 'Descargar todas (ZIP)'}
                </a>
              ))}
              <p className="vc-nota">En el celular también podés guardarlas de a una: tocá cada foto.</p>
            </div>
          )}
          {copias > 0 && (
            <p className="cp-copias">
              {v.estado_copias === 'entregado'
                ? `Tus copias impresas ya fueron entregadas.`
                : `${estudio} está preparando ${copias === 1 ? 'tu copia impresa' : `tus ${copias} copias impresas`}. ${
                    v.entrega === 'envio'
                      ? `Te las envía a ${v.direccion}.`
                      : ev?.copias_retiro_lugar
                        ? `Las retirás en: ${ev.copias_retiro_lugar}.`
                        : 'Te va a escribir para coordinar dónde retirarlas.'
                  }`}
              {waLink && v.estado_copias !== 'entregado' && (
                <>
                  {' '}
                  <a href={waLink} target="_blank" rel="noreferrer">
                    Escribir por WhatsApp
                  </a>
                </>
              )}
            </p>
          )}
        </section>
      )}

      {v.estado === 'pendiente' && (
        <section className="cp-caja">
          <Esperar />
          <span className="cp-sello espera" aria-hidden />
          <h2>Estamos confirmando tu pago</h2>
          <p className="cp-texto">
            Suele tardar unos segundos y esta página se actualiza sola. Si pagaste en efectivo, se acredita cuando lo abonás y te avisamos por mail a{' '}
            {v.comprador_email}.
          </p>
        </section>
      )}

      {(v.estado === 'rechazado' || v.estado === 'reintegrado') && (
        <section className="cp-caja">
          <span className="cp-sello mal" aria-hidden>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M7 7l10 10M17 7L7 17" />
            </svg>
          </span>
          <h2>{v.estado === 'rechazado' ? 'El pago no se completó' : 'Esta compra fue reintegrada'}</h2>
          <p className="cp-texto">
            {v.estado === 'rechazado'
              ? 'No se cobró nada. Tu carrito sigue guardado: podés volver a intentarlo con otro medio de pago.'
              : 'El dinero se devolvió a tu medio de pago.'}
          </p>
          {ev && v.estado === 'rechazado' && (
            <a className="vc-pagar cp-boton" href={`/e/${ev.slug}`}>
              Volver a la galería
            </a>
          )}
        </section>
      )}

      {fotos.length > 0 && (
        <section className="cp-fotos" aria-label="Tus fotos">
          {fotos.map((p) => (
            <a key={p.id} href={p.url} className="cp-foto" style={{ aspectRatio: `${p.w} / ${p.h}` }} aria-label="Descargar foto">
              <img src={p.thumb} alt="" loading="lazy" />
              <span aria-hidden>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" />
                </svg>
              </span>
            </a>
          ))}
        </section>
      )}

      <section className="cp-detalle">
        <dl className="vc-resumen">
          {v.items.map((l) => (
            <div key={l.titulo}>
              <dt>
                {l.cantidad > 1 ? `${l.cantidad} × ` : ''}
                {l.titulo}
              </dt>
              <dd>{pesos(l.cantidad * l.unitario)}</dd>
            </div>
          ))}
          <div className="vc-total">
            <dt>Total</dt>
            <dd>{pesos(v.total)}</dd>
          </div>
        </dl>
        <p className="vc-nota">
          Compra del {new Date(v.created_at).toLocaleDateString('es-AR')} · Pagado a {estudio} con Mercado Pago
          {v.mp_payment_id ? ` · Operación ${v.mp_payment_id}` : ''}
        </p>
      </section>
    </main>
  );
}
