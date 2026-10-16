import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { countPhotos, db, getPhotos, getPrintOrder, printSizesOf, publicUrl, siteUrl, type EventRow } from '@/lib/server';
import { deleteEvent, deletePhoto } from '../actions';
import EventSettings from './EventSettings';
import CopyButton from './CopyButton';
import WebUploader from './WebUploader';

export const dynamic = 'force-dynamic';

export default async function EventAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await db().from('gv_events').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const ev = data as EventRow;

  const link = `${siteUrl()}/e/${ev.slug}`;
  const [qr, total] = await Promise.all([
    QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }),
    countPhotos(ev.id),
  ]);
  // Todas las fotos del evento (de a 1000), las más nuevas primero
  const photos: Awaited<ReturnType<typeof getPhotos>> = [];
  for (let i = 0, before: string | undefined; i < 10; i++) {
    const page = await getPhotos(ev.id, { limit: 1000, includeHidden: true, before });
    photos.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1].created_at;
  }
  const pedido = await getPrintOrder(ev.id, printSizesOf(ev));
  const listaTexto = pedido.items.map((i) => `${i.name} - ${i.size} x${i.qty}`).join('\n');
  const cmd = `node subir.mjs --evento ${ev.slug} --carpeta "RUTA\\A\\TU\\CARPETA"`;

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <Link href="/admin" style={{ color: 'var(--muted)', fontSize: 13, textDecoration: 'none' }}>
            ← Eventos
          </Link>
          <h1 style={{ marginTop: 6 }}>{ev.name}</h1>
          {ev.subtitle && <p style={{ color: 'var(--muted)' }}>{ev.subtitle}</p>}
        </div>
        <a className="btn ghost" href={link} target="_blank" rel="noreferrer">
          Ver galería ↗
        </a>
      </div>

      {pedido.items.length > 0 && (
        <section className="pn-card pedido" style={{ marginBottom: 18 }}>
          <div className="pn-top" style={{ marginBottom: 14, alignItems: 'center' }}>
            <div>
              <h2 style={{ margin: 0 }}>Pedido de impresión del cliente</h2>
              <p style={{ fontSize: 15, marginTop: 6 }}>
                <b>{pedido.items.length}</b> fotos · <b>{pedido.copias}</b> copias —{' '}
                {pedido.porTamano.map(([s, n]) => `${n} × ${s}`).join(' · ')}
              </p>
              <p style={{ fontSize: 13, color: 'var(--muted)' }}>
                {ev.print_sent_at
                  ? `Enviado por el cliente el ${new Date(ev.print_sent_at).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' })}`
                  : 'El cliente todavía está eligiendo (no tocó "Enviar pedido")'}
              </p>
            </div>
            <CopyButton text={listaTexto} label="Copiar lista" />
          </div>
          <div className="pedido-grid">
            {pedido.items.map((i) => (
              <div key={i.id} className="pedido-it">
                <img src={i.thumb} alt="" loading="lazy" />
                <div>
                  <b>{i.name}</b>
                  <span>
                    {i.size} cm · {i.qty} {i.qty === 1 ? 'copia' : 'copias'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="pn-two">
        <aside style={{ display: 'grid', gap: 18, alignContent: 'start' }}>
          <section className="pn-card" style={{ display: 'grid', gap: 14 }}>
            <h2 style={{ margin: 0 }}>QR para los invitados</h2>
            <div className="qr-box" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="link">{link}</p>
            <div className="row">
              <CopyButton text={link} label="Copiar link" />
              <a className="btn ghost" href={`/api/qr/${ev.slug}`} download={`qr-${ev.slug}.png`}>
                QR en PNG
              </a>
              <Link className="btn ghost" href={`/admin/${ev.id}/cartel`}>
                Cartel A5
              </Link>
            </div>
          </section>

          <section className="pn-card" style={{ display: 'grid', gap: 10 }}>
            <h2 style={{ margin: 0 }}>Subida automática (notebook)</h2>
            <p style={{ fontSize: 13, color: 'var(--muted)' }}>
              En la carpeta <code>uploader</code>, cambiá la ruta por la carpeta donde caen las fotos:
            </p>
            <div className="code">{cmd}</div>
            <CopyButton text={cmd} label="Copiar comando" />
          </section>
        </aside>

        <div style={{ display: 'grid', gap: 18, alignContent: 'start' }}>

          <section className="pn-card">
            <h2>Subir fotos</h2>
            <WebUploader slug={ev.slug} total={total} />
          </section>

          <section className="pn-card">
            <h2>Opciones</h2>
            <EventSettings
              ev={ev}
              logoUrl={ev.logo_path ? publicUrl(ev.logo_path) : null}
              coverUrl={ev.cover_path ? publicUrl(ev.cover_path) : null}
            />
          </section>

          <section className="pn-card">
            <h2>
              Fotos · {total}
              {total > photos.length ? ` (mostrando las últimas ${photos.length})` : ''}
            </h2>
            {photos.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>Todavía no hay fotos. Arrancá el script de subida.</p>
            ) : (
              <div className="pn-photos">
                {photos.map((p) => (
                  <div className={`pn-ph${p.hidden ? ' oculta' : ''}`} key={p.id} style={{ background: p.color || undefined }}>
                    <img src={publicUrl(p.thumb_path)} alt="" loading="lazy" />
                    <span>{p.original_name}{p.hidden ? ' · oculta' : ''}{p.to_print ? ' · 🖨' : ''}</span>
                    <form action={deletePhoto}>
                      <input type="hidden" name="id" value={p.id} />
                      <button title="Quitar de la galería" aria-label="Quitar foto">
                        ✕
                      </button>
                    </form>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="pn-card" style={{ borderColor: 'rgba(255,123,123,.25)' }}>
            <h2>Borrar evento</h2>
            <form action={deleteEvent} className="f">
              <input type="hidden" name="id" value={ev.id} />
              <label>
                Borra el evento y todas sus fotos para siempre. Escribí BORRAR para confirmar.
                <input type="text" name="confirm" pattern="BORRAR" required autoComplete="off" />
              </label>
              <div>
                <button className="btn danger">Borrar evento</button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
