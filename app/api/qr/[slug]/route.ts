import QRCode from 'qrcode';
import { getEventBySlug, siteUrl } from '@/lib/server';
import { accesoEvento } from '@/lib/acceso';

// QR en PNG de alta resolución (1600 px) para diseño o impresión. Solo el admin o el dueño del evento.
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ev = await getEventBySlug(slug);
  if (!ev || !(await accesoEvento(ev.id))) return new Response('No encontrado', { status: 404 });
  const png = await QRCode.toBuffer(`${siteUrl()}/e/${slug}`, {
    type: 'png',
    width: 1600,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Content-Disposition': `attachment; filename="qr-${slug}.png"`,
    },
  });
}
