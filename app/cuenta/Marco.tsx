import Link from 'next/link';

/** Pantalla de cuenta (ingresar / registro): marca arriba, tarjeta angosta al centro. */
export default function Marco({ titulo, bajada, children }: { titulo: string; bajada?: string; children: React.ReactNode }) {
  return (
    <main className="ct" data-theme="oscuro">
      <Link href="/" className="ct-marca">
        Fotos en vivo
      </Link>
      <section className="ct-card">
        <h1>{titulo}</h1>
        {bajada && <p className="ct-bajada">{bajada}</p>}
        {children}
      </section>
    </main>
  );
}
