import Link from 'next/link';

/** Marco de las páginas legales: misma estética que el inicio, texto cómodo de leer. */
export default function Legal({ titulo, actualizado, children }: { titulo: string; actualizado: string; children: React.ReactNode }) {
  return (
    <main className="lp legal">
      <div className="lp-w legal-w">
        <Link href="/" className="legal-marca">
          Fotos en vivo
        </Link>
        <h1>{titulo}</h1>
        <p className="legal-fecha">Última actualización: {actualizado}</p>
        <div className="legal-texto">{children}</div>
        <p className="legal-pie">
          <Link href="/privacidad">Privacidad</Link> · <Link href="/terminos">Términos</Link> · <Link href="/">Inicio</Link>
        </p>
      </div>
    </main>
  );
}
