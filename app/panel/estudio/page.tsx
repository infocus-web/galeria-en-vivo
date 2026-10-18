import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { publicUrl } from '@/lib/server';
import { estadoConexion } from '@/lib/mp';
import { comisionPct } from '@/lib/ventas';
import ConexionMP from './ConexionMP';
import FormEstudio from './FormEstudio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Mi estudio · Fotos en vivo' };

export default async function Estudio({ searchParams }: { searchParams: Promise<{ mp?: string }> }) {
  const f = await requireFotografo();
  const [{ mp }, conexion, comision] = await Promise.all([searchParams, estadoConexion(f.id), comisionPct(f.id)]);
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
      <section className="pn-card" id="mercadopago" style={{ marginTop: 16 }}>
        <h2>Cobros</h2>
        <ConexionMP
          conectado={conexion.conectado}
          cuenta={conexion.conectado ? conexion.mpUserId : null}
          desde={conexion.conectado ? conexion.desde : null}
          comision={comision}
          aviso={mp ?? null}
        />
      </section>
    </main>
  );
}
