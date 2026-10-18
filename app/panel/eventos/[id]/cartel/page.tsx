import { notFound } from 'next/navigation';
import { accesoEvento } from '@/lib/acceso';
import { getEventById } from '@/lib/server';
import Cartel from '@/components/evento/Cartel';

export const dynamic = 'force-dynamic';

export default async function CartelFotografo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ev = (await accesoEvento(id)) ? await getEventById(id) : null;
  if (!ev) notFound();
  return <Cartel ev={ev} volver={`/panel/eventos/${ev.id}`} />;
}
