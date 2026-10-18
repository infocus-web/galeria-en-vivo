import { notFound } from 'next/navigation';
import { getEventById } from '@/lib/server';
import PanelEvento from '@/components/evento/PanelEvento';

export const dynamic = 'force-dynamic';

// /admin está protegido por el middleware (contraseña); las acciones lo vuelven a chequear.
export default async function EventAdmin({ params }: { params: Promise<{ id: string }> }) {
  const ev = await getEventById((await params).id);
  if (!ev) notFound();
  return <PanelEvento ev={ev} admin />;
}
