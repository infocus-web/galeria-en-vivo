import type { Metadata } from 'next';
import Legal from '../Legal';

export const metadata: Metadata = { title: 'Términos del servicio · Fotos en vivo' };

const CONTACTO = 'alderpol@gmail.com';

export default function Terminos() {
  return (
    <Legal titulo="Términos del servicio" actualizado="18 de octubre de 2026">
      <p>Al usar Fotos en vivo aceptás estos términos. Si no estás de acuerdo, no uses el servicio.</p>

      <h2>El servicio</h2>
      <p>
        Fotos en vivo permite a fotógrafos publicar las fotos de sus eventos en galerías online y, si quieren, venderlas. Cada fotógrafo es
        responsable de las fotos que sube, de tener los permisos de las personas fotografiadas y de los precios que fija.
      </p>

      <h2>Compras</h2>
      <p>
        Las fotos se pagan con Mercado Pago, directo al fotógrafo. Las fotos digitales se descargan al confirmarse el pago; las copias
        impresas las prepara y entrega el fotógrafo. Ante cualquier problema con una compra, escribile al fotógrafo o a nosotros.
      </p>

      <h2>Uso de las fotos</h2>
      <p>
        Las fotos compradas son para uso personal. Los derechos de autor siguen siendo del fotógrafo. No está permitido quitar la marca de
        agua de las fotos de muestra ni usarlas sin comprarlas.
      </p>

      <h2>Cuentas</h2>
      <p>
        Las cuentas de fotógrafo se habilitan al confirmar el mail. Podemos suspender una cuenta si se usa para algo ilegal o contrario a
        estos términos.
      </p>

      <h2>Responsabilidad</h2>
      <p>
        Hacemos lo posible para que el servicio funcione sin cortes, pero no podemos garantizarlo. Recomendamos a los fotógrafos conservar
        siempre sus propias copias de las fotos.
      </p>

      <h2>Contacto</h2>
      <p>
        Para cualquier consulta: <a href={`mailto:${CONTACTO}`}>{CONTACTO}</a>.
      </p>
    </Legal>
  );
}
