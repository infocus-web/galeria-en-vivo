import type { Metadata } from 'next';
import { requireFotografo } from '@/lib/acceso';
import InicioFotografo from '@/components/panel/InicioFotografo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mis eventos · Fotos en vivo' };

export default async function Panel() {
  const f = await requireFotografo();
  return <InicioFotografo f={f} />;
}
