import type { Metadata } from 'next';
import { db, getEventBySlug, getPhotos, getPrecios, publicUrl, toClient, type EventRow, type PhotoRow } from '@/lib/server';
import { estadoConexion, mpConfigurado } from '@/lib/mp';
import Gallery from './Gallery';
import { albumStatus } from '@/lib/album';
import { linkRed } from '@/lib/redes';
import { tieneCaras } from '@/lib/caras';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<{ fotos?: string }> };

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

/** Nombre, logo y WhatsApp del fotógrafo para el crédito al pie. */
async function creditoDe(fotografoId?: string | null) {
  if (!fotografoId) return null;
  const { data } = await db().from('fotografos').select('nombre,logo_path,whatsapp,color_marca,instagram,instagram_en_galeria').eq('id', fotografoId).maybeSingle();
  if (!data) return null;
  return {
    nombre: data.nombre as string,
    logo: data.logo_path ? publicUrl(data.logo_path as string) : null,
    whatsapp: (data.whatsapp as string | null) || null,
    color: (data.color_marca as string | null) || null,
    red: data.instagram_en_galeria && data.instagram ? linkRed(data.instagram as string) : null,
  };
}

/** Precios y si el fotógrafo ya conectó Mercado Pago, para los eventos en venta. */
async function ventaDe(ev: EventRow, estudio: string | null, whatsapp: string | null) {
  if (ev.modo !== 'venta' || !ev.fotografo_id) return null;
  const [precios, conexion] = await Promise.all([getPrecios(ev.id), estadoConexion(ev.fotografo_id)]);
  if (!precios.length) return null;
  return {
    precios: precios.map(({ tipo, cantidad, tamano, precio }) => ({ tipo, cantidad, tamano, precio })),
    estudio: estudio || 'el fotógrafo',
    cobra: mpConfigurado() && conexion.conectado,
    whatsapp,
    lupa: ev.lupa ?? 'nitida',
    entrega: {
      minimo: ev.copias_minimo ?? null,
      retiro: ev.copias_retiro ?? true,
      lugar: ev.copias_retiro_lugar ?? null,
      envio: ev.copias_envio ?? null,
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

export default async function EventPage({ params, searchParams }: Props) {
  const { slug } = await params;
  // Link con algunas fotos compartidas: ?fotos=id,id,…
  const fotosParam = (await searchParams)?.fotos;
  const compartidas = typeof fotosParam === 'string' ? fotosParam.split(',').filter((x) => /^[\w-]{8,64}$/.test(x)).slice(0, 60) : null;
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

  const st = albumStatus(ev);
  if (st.estado === 'vencido' || st.estado === 'archivado') {
    return (
      <main className="g-wrap g-fin" data-theme={ev.theme}>
        {ev.cover_path ? (
          <img className="g-fin-cover" src={publicUrl(ev.cover_path)} alt={ev.name} />
        ) : (
          <h1 className="g-fin-title">{ev.name}</h1>
        )}
        <p className="g-fin-msg">Este álbum online finalizó.</p>
        <p className="g-fin-sub">Gracias por acompañarnos.</p>
      </main>
    );
  }

  const [photos, credito, selfie] = await Promise.all([
    allPhotos(ev.id).then((l) => l.map(toClient)),
    creditoDe(ev.fotografo_id),
    tieneCaras(ev.id).catch(() => false),
  ]);
  const venta = await ventaDe(ev, credito?.nombre ?? null, credito?.whatsapp ?? null);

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
      order={ev.sort_order === 'asc' || ev.sort_order === 'manual' ? ev.sort_order : 'desc'}
      credito={credito}
      venta={venta}
      compartidas={compartidas}
      selfie={selfie}
    />
  );
}
