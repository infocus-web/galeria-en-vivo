import QRCode from 'qrcode';
import { siteUrl } from '@/lib/server';

// QR en PNG de alta resolución (1600 px) para diseño o impresión. Protegido por el middleware.
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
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
