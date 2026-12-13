import type { Metadata } from 'next';
import Legal from '../Legal';

export const metadata: Metadata = { title: 'Política de privacidad · Fotos en vivo' };

const CONTACTO = 'alderpol@gmail.com';

export default function Privacidad() {
  return (
    <Legal titulo="Política de privacidad" actualizado="18 de octubre de 2026">
      <p>
        Fotos en vivo es una plataforma para que fotógrafos publiquen las fotos de sus eventos en una galería online, en tiempo real, y
        las vendan si quieren. Esta política explica qué datos usamos, para qué y cómo los cuidamos.
      </p>

      <h2>Qué datos usamos</h2>
      <ul>
        <li>
          <b>Fotógrafos:</b> nombre del estudio, mail, WhatsApp, logo e Instagram o web si los cargan, y la conexión con su cuenta de
          Mercado Pago para cobrar.
        </li>
        <li>
          <b>Clientes que contratan el evento:</b> el usuario, la clave (guardada cifrada) y el mail que les asigna el fotógrafo.
        </li>
        <li>
          <b>Invitados que compran fotos:</b> nombre, mail y, si lo dejan, WhatsApp y dirección de envío. Los pagos los procesa Mercado
          Pago: nosotros no vemos ni guardamos datos de tarjetas.
        </li>
        <li>
          <b>Fotos:</b> las que sube el fotógrafo de cada evento.
        </li>
      </ul>

      <h2>Para qué los usamos</h2>
      <p>
        Para mostrar las galerías, entregar las fotos compradas, avisar por mail de cada compra, coordinar la entrega de copias impresas
        y mantener el servicio funcionando. No vendemos ni cedemos datos a terceros con fines publicitarios.
      </p>

      <h2>Google Drive</h2>
      <p>
        La plataforma guarda las fotos en alta resolución en una cuenta de Google Drive propia. Para eso usa el permiso de Google
        «drive.file», que solo da acceso a los archivos que la misma aplicación crea: no puede ver, leer ni modificar ningún otro archivo
        del Drive. Esos archivos se usan únicamente para guardar las fotos y entregarlas a quien las compró o al cliente del evento.
      </p>
      <p>
        El uso y la transferencia de información recibida de las APIs de Google cumple la{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Política de Datos del Usuario de los Servicios de las APIs de Google
        </a>
        , incluidos los requisitos de uso limitado.
      </p>

      <h2>Búsqueda por selfie</h2>
      <p>
        En algunas galerías podés buscar tus fotos con una selfie. La selfie se analiza en tu propio celular y no se sube ni se guarda:
        al servidor solo llega una serie de números que describe la cara, se usa para buscar en las fotos de ese evento y no se
        conserva. Las caras de las fotos del evento se guardan de la misma forma (solo números, no imágenes) y se borran junto con
        las fotos cuando vence el álbum. Usar la búsqueda es opcional: si no querés, podés ver todas las fotos sin hacerlo.
      </p>

      <h2>Servicios que usamos</h2>
      <p>
        Supabase (base de datos y almacenamiento de las versiones web), Vercel (alojamiento del sitio), Google Drive (fotos en alta),
        Mercado Pago (cobros) y Resend (envío de mails). Cada uno trata los datos solo para prestar su servicio.
      </p>

      <h2>Cuánto tiempo los guardamos</h2>
      <p>
        Las galerías quedan online el tiempo que contrate el cliente del evento; después se archivan y las fotos se borran. Los datos de
        compras se conservan por obligaciones contables. Podés pedir que borremos tus datos en cualquier momento.
      </p>

      <h2>Tus derechos</h2>
      <p>
        Podés pedir acceso, corrección o eliminación de tus datos escribiéndonos a <a href={`mailto:${CONTACTO}`}>{CONTACTO}</a>. Según
        la Ley 25.326 de Protección de Datos Personales, también podés acudir a la Agencia de Acceso a la Información Pública.
      </p>
    </Legal>
  );
}
