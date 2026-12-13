import type { Metadata } from 'next';
import QRCode from 'qrcode';
import { getEventBySlug, getPhotos, publicUrl, siteUrl, toClient } from '@/lib/server';
import { albumStatus } from '@/lib/album';
import Pantalla from './Pantalla';
import './pantalla.css';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<{ seg?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ev = await getEventBySlug((await params).slug);
  return { title: ev ? `${ev.name} · Pantalla en vivo` : 'Pantalla en vivo' };
}

/**
 * Pantalla en vivo: para proyectar en el salón o mostrar en una tele.
 * Va pasando las fotos y, apenas entra una nueva, la muestra primero.
 * En los eventos en venta no se proyectan las fotos (la muestra está difuminada):
 * se muestra el QR grande sobre un mosaico de fondo.
 */
export default async function PantallaPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const segParam = Number((await searchParams)?.seg);
  const segundos = Number.isFinite(segParam) && segParam >= 3 && segParam <= 60 ? segParam : 7;
  const ev = await getEventBySlug(slug);
  const st = ev ? albumStatus(ev) : null;

  if (!ev || !ev.active || st?.estado === 'vencido' || st?.estado === 'archivado') {
    return (
      <main className="pv-wrap pv-vacia">
        <p className="pv-aviso">Esta galería no está disponible.</p>
      </main>
    );
  }

  const link = `${siteUrl()}/e/${ev.slug}`;
  const [fotos, qr] = await Promise.all([
    getPhotos(ev.id, { limit: 300 }).then((l) => l.map(toClient)),
    QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#ffffff' } }),
  ]);

  return (
    <Pantalla
      slug={ev.slug}
      eventId={ev.id}
      nombre={ev.name}
      logo={ev.logo_path ? publicUrl(ev.logo_path) : null}
      qr={qr}
      link={link.replace(/^https?:\/\//, '')}
      inicial={fotos}
      segundos={segundos}
      venta={ev.modo === 'venta'}
    />
  );
}
