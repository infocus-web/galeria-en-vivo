import type { Metadata } from 'next';
import Marco from '../cuenta/Marco';
import { FormRegistro } from '../cuenta/Formularios';

export const metadata: Metadata = { title: 'Crear cuenta · Fotos en vivo' };

export default function Registro() {
  return (
    <Marco titulo="Crear cuenta" bajada="Revisamos cada cuenta antes de habilitarla. Te avisamos por mail.">
      <FormRegistro />
    </Marco>
  );
}
