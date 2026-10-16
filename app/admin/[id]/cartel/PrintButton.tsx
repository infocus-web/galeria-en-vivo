'use client';

export default function PrintButton() {
  return (
    <button className="btn" style={{ background: '#1a1917', color: '#fbfaf7' }} onClick={() => window.print()}>
      Imprimir / guardar PDF
    </button>
  );
}
