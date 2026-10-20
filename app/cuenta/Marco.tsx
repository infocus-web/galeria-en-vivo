import Link from 'next/link';

/**
 * Pantalla de cuenta (ingresar / registro): en la compu, foto de un fotógrafo trabajando a la izquierda
 * y el formulario a la derecha; en el celular, solo el formulario sobre la foto oscurecida.
 */
export default function Marco({ titulo, bajada, children }: { titulo: string; bajada?: string; children: React.ReactNode }) {
  return (
    <main className="ct" data-theme="oscuro">
      <aside className="ct-foto" aria-hidden>
        <span className="ct-foto-live">
          <i />
          En vivo
        </span>
        <blockquote>
          <p>Mientras sacás, ellos ya la están viendo.</p>
          <span>Galerías en vivo para fotógrafos de eventos</span>
        </blockquote>
      </aside>
      <div className="ct-lado">
        <Link href="/" className="ct-marca">
          Fotos en vivo
        </Link>
        <section className="ct-card">
          <h1>{titulo}</h1>
          {bajada && <p className="ct-bajada">{bajada}</p>}
          {children}
        </section>
      </div>
    </main>
  );
}
