'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Mientras el pago se confirma, vuelve a consultar cada 5 s (hasta 3 minutos). */
export function Esperar() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const t = setInterval(() => {
      if (++n > 36) return clearInterval(t);
      router.refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

/** Con la compra aprobada, vacía el carrito que quedó guardado en el navegador. */
export function VaciarCarrito({ eventId }: { eventId: string }) {
  useEffect(() => {
    try {
      localStorage.removeItem(`carrito-${eventId}`);
    } catch {}
  }, [eventId]);
  return null;
}
