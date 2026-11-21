'use client';

/** Abre la impresión del navegador: el cliente elige «Guardar como PDF». */
export default function BotonPDF({ className = 'acp-btn acp-chico no-imprimir', texto = 'Guardar PDF' }: { className?: string; texto?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.print()}>
      {texto}
    </button>
  );
}
