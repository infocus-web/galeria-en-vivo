import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { db, publicUrl, siteUrl, type EventRow } from '@/lib/server';
import PrintButton from './PrintButton';

export const dynamic = 'force-dynamic';

export default async function Cartel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await db().from('gv_events').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const ev = data as EventRow;
  const link = `${siteUrl()}/e/${ev.slug}`;
  const qr = await QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1a1917', light: '#fbfaf7' } });

  return (
    <main className="cartel-page">
      <div className="row no-print" style={{ justifyContent: 'center' }}>
        <Link className="btn ghost" href={`/admin/${ev.id}`} style={{ color: '#1a1917', borderColor: '#bbb' }}>
          ← Volver
        </Link>
        <PrintButton />
      </div>
      <article className="cartel">
        {ev.logo_path && <img className="c-logo" src={publicUrl(ev.logo_path)} alt="" />}
        <h1 className="c-title">{ev.name}</h1>
        {ev.subtitle && <p className="c-sub">{ev.subtitle}</p>}
        <div className="c-qr" dangerouslySetInnerHTML={{ __html: qr }} />
        <p className="c-cta">Escaneá y mirá las fotos en vivo</p>
        <p className="c-url">{link.replace(/^https?:\/\//, '')}</p>
      </article>
    </main>
  );
}
