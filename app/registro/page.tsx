import type { Metadata } from 'next';
import Marco from '../cuenta/Marco';
import { FormRegistro } from '../cuenta/Formularios';

export const metadata: Metadata = { title: 'Crear cuenta · Fotos en vivo' };

export default function Registro() {
  return (
    <Marco titulo="Crear cuenta" bajada="Es gratis. Confirmás tu mail, conectás tu Mercado Pago y ya podés crear tu primer evento.">
      <FormRegistro />
    </Marco>
  );
}
