import type { Metadata } from 'next';
import { getEventBySlug, getPhotos, publicUrl, toClient, type PhotoRow } from '@/lib/server';
import Gallery from './Gallery';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const ev = await getEventBySlug(slug);
  if (!ev || !ev.active) return { title: 'Galería no disponible' };
  return {
    title: ev.name,
    description: ev.subtitle || 'Las fotos del evento, en vivo',
    openGraph: {
      title: ev.name,
      description: 'Mirá las fotos en vivo',
      images: ev.cover_path ? [publicUrl(ev.cover_path)] : undefined,
    },
  };
}

/** Trae todas las fotos del evento (de a 1000), las más nuevas primero. */
async function allPhotos(eventId: string) {
  const out: PhotoRow[] = [];
  let before: string | undefined;
  for (let i = 0; i < 10; i++) {
    const page = await getPhotos(eventId, { before, limit: 1000 });
    out.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1].created_at;
  }
  return out;
}

export default async function EventPage({ params }: Props) {
  const { slug } = await params;
  const ev = await getEventBySlug(slug);

  if (!ev || !ev.active) {
    return (
      <main className="g-wrap" data-theme="oscuro">
        <div className="g-empty" style={{ paddingTop: '30vh' }}>
          Esta galería no está disponible.
        </div>
      </main>
    );
  }

  const photos = (await allPhotos(ev.id)).map(toClient);

  return (
    <Gallery
      slug={ev.slug}
      eventId={ev.id}
      name={ev.name}
      subtitle={ev.subtitle}
      logo={ev.logo_path ? publicUrl(ev.logo_path) : null}
      cover={ev.cover_path ? publicUrl(ev.cover_path) : null}
      theme={ev.theme}
      allowDownload={ev.allow_download}
      allowShare={ev.allow_share}
      initial={photos}
      order={ev.sort_order === 'asc' ? 'asc' : 'desc'}
    />
  );
}
