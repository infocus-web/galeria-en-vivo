import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { publicUrl } from '@/lib/server';
import FormEstudio from './FormEstudio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mi estudio · Fotos en vivo' };

export default async function Estudio() {
  const f = await requireFotografo();
  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <Link href="/panel" style={{ color: 'var(--muted)', fontSize: 13, textDecoration: 'none' }}>
            ← Mis eventos
          </Link>
          <h1 style={{ marginTop: 6 }}>Mi estudio</h1>
        </div>
      </div>
      <section className="pn-card">
        <FormEstudio f={f} logoUrl={f.logo_path ? publicUrl(f.logo_path) : null} />
      </section>
    </main>
  );
}
