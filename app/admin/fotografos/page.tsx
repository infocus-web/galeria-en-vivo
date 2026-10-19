import Link from 'next/link';
import ListaFotografos from '@/components/admin/ListaFotografos';

export const dynamic = 'force-dynamic';

/** /admin de respaldo (entrada con contraseña). Con la cuenta de admin todo esto está en /panel/plataforma. */
export default function Fotografos() {
  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <Link href="/admin" style={{ color: 'var(--muted)', fontSize: 13, textDecoration: 'none' }}>
            ← Eventos
          </Link>
          <h1 style={{ marginTop: 6 }}>Fotógrafos</h1>
        </div>
      </div>
      <ListaFotografos verBase="/admin/fotografos" />
    </main>
  );
}
