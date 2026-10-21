import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { esAdmin, FOTOGRAFO_FIELDS, type Fotografo } from '@/lib/acceso';
import { db } from '@/lib/server';
import InicioFotografo from '@/components/panel/InicioFotografo';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Ver como fotógrafo · Fotos en vivo' };

/** El administrador ve el inicio de un fotógrafo tal como lo ve él (sin formularios). */
export default async function VerComo({ params }: { params: Promise<{ id: string }> }) {
  if (!(await esAdmin())) redirect('/admin/login');
  const { id } = await params;
  const { data } = await db().from('fotografos').select(FOTOGRAFO_FIELDS).eq('id', id).maybeSingle();
  if (!data) notFound();
  return <InicioFotografo f={data as Fotografo} vista />;
}
