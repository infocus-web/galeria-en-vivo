import { notFound } from 'next/navigation';
import { accesoEvento } from '@/lib/acceso';
import { getEventById } from '@/lib/server';
import PanelEvento from '@/components/evento/PanelEvento';

export const dynamic = 'force-dynamic';

export default async function EventoFotografo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Mismo 404 si no existe o si es de otro fotógrafo
  const ev = (await accesoEvento(id)) ? await getEventById(id) : null;
  if (!ev) notFound();
  return <PanelEvento ev={ev} admin={false} />;
}
