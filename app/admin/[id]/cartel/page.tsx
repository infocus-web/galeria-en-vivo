import { notFound } from 'next/navigation';
import { getEventById } from '@/lib/server';
import Cartel from '@/components/evento/Cartel';

export const dynamic = 'force-dynamic';

export default async function CartelAdmin({ params }: { params: Promise<{ id: string }> }) {
  const ev = await getEventById((await params).id);
  if (!ev) notFound();
  return <Cartel ev={ev} volver={`/admin/${ev.id}`} />;
}
