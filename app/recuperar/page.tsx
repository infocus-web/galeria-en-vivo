import type { Metadata } from 'next';
import Marco from '../cuenta/Marco';
import { FormRecuperar } from '../cuenta/Formularios';

export const metadata: Metadata = { title: 'Recuperar contraseña · Fotos en vivo' };

export default function Recuperar() {
  return (
    <Marco titulo="Recuperar contraseña" bajada="Te mandamos un link por mail para elegir una nueva.">
      <FormRecuperar />
    </Marco>
  );
}
