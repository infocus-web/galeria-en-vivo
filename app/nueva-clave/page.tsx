import type { Metadata } from 'next';
import Marco from '../cuenta/Marco';
import { FormNuevaClave } from '../cuenta/Formularios';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contraseña nueva · Fotos en vivo' };

// Se llega desde el link del mail de recuperación (el middleware exige la sesión que abre ese link)
export default function NuevaClave() {
  return (
    <Marco titulo="Contraseña nueva" bajada="Elegí la contraseña con la que vas a ingresar.">
      <FormNuevaClave />
    </Marco>
  );
}
