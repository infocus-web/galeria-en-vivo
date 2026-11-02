import type { Metadata } from 'next';
import Link from 'next/link';
import Consulta from './Consulta';
import { DEMO_URL } from '@/lib/demo';

export const metadata: Metadata = { title: 'Ayuda · Fotos en vivo' };

const TEMAS: { id: string; titulo: string; items: { p: string; r: React.ReactNode }[] }[] = [
  {
    id: 'empezar',
    titulo: 'Empezar',
    items: [
      {
        p: '¿Cómo creo un evento?',
        r: (
          <>
            En <Link href="/panel/eventos">Eventos</Link> tocá «Nuevo evento», ponele nombre y listo: ya tenés la galería, el QR y la subida de
            fotos.
          </>
        ),
      },
      {
        p: '¿Cómo llegan los invitados a la galería?',
        r: 'Con el QR del evento: imprimilo desde el evento («Cartel con QR») y ponelo en las mesas o en la entrada. También podés copiar el link y mandarlo por WhatsApp.',
      },
      {
        p: '¿Qué ven en la galería?',
        r: 'Las fotos aparecen solas a medida que las subís, sin recargar. Abajo se ve tu logo, tu WhatsApp y, si querés, tu Instagram.',
      },
    ],
  },
  {
    id: 'subir',
    titulo: 'Subir fotos',
    items: [
      {
        p: '¿Cuál es la forma más cómoda?',
        r: 'La subida automática: en el evento elegís la carpeta donde exporta Lightroom o Capture One, y cada foto nueva sube sola mientras la pestaña esté abierta (Chrome o Edge en la compu).',
      },
      {
        p: '¿Puedo subir desde el celular?',
        r: 'Sí, arrastrando o eligiendo las fotos en «Subir fotos» dentro del evento.',
      },
      {
        p: '¿Cómo borro varias fotos?',
        r: 'En el evento, en la grilla de fotos, tocá «Seleccionar», marcá las que quieras (o «Todas») y borralas juntas.',
      },
    ],
  },
  {
    id: 'vender',
    titulo: 'Vender fotos',
    items: [
      {
        p: '¿Cómo activo la venta?',
        r: 'En el evento, elegí «Venta» en «Venta de fotos» y poné tus precios: foto suelta, paquetes, todas las fotos y copias impresas. Si ya habías subido fotos, al guardar se les pone la marca de agua (tarda unos minutos).',
      },
      {
        p: '¿Cómo cobro?',
        r: (
          <>
            Conectá tu Mercado Pago en <Link href="/panel/estudio#mercadopago">Mi estudio</Link>. Lo que pagan los invitados entra directo en tu
            cuenta; la comisión de la plataforma se descuenta sola.
          </>
        ),
      },
      {
        p: '¿Cómo reciben las fotos?',
        r: 'Al pagar, descargan las fotos en alta y sin marca de agua, y les llega el link por mail para volver a bajarlas.',
      },
      {
        p: '¿Y las copias impresas?',
        r: (
          <>
            Aparecen en <Link href="/panel/pedidos">Pedidos</Link> con la forma de entrega (retiro o envío). Desde ahí las marcás como impresas o
            entregadas.
          </>
        ),
      },
    ],
  },
  {
    id: 'clientes',
    titulo: 'Tu cliente (quien te contrató)',
    items: [
      {
        p: '¿Cómo le doy acceso a su panel?',
        r: 'En Opciones del evento escribí un usuario, tocá «Generar» para la clave y «Guardar». Después «Copiar mensaje para el cliente» y mandáselo.',
      },
      {
        p: '¿Qué puede hacer?',
        r: 'Ocultar o borrar fotos de la galería, elegir fotos para imprimir y descargar todas en alta. Puede cambiar su clave cuando quiera.',
      },
    ],
  },
];

export default function Ayuda() {
  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Ayuda</h1>
          <p className="app-bajada">Respuestas rápidas para lo de todos los días.</p>
        </div>
      </div>
      <div className="ay">
        <nav className="ay-indice" aria-label="Temas">
          {TEMAS.map((t) => (
            <a key={t.id} href={`#${t.id}`}>
              {t.titulo}
            </a>
          ))}
          <a className="ay-ejemplo" href={DEMO_URL} target="_blank" rel="noreferrer">
            Ver una galería de ejemplo ↗
          </a>
          <a className="ay-ejemplo" href="/#como-funciona" target="_blank" rel="noreferrer">
            Ver el video de cómo funciona ↗
          </a>
        </nav>
        <div className="ay-temas">
          {TEMAS.map((t) => (
            <section key={t.id} id={t.id} className="ay-tema" aria-labelledby={`${t.id}-tit`}>
              <h2 id={`${t.id}-tit`}>{t.titulo}</h2>
              {t.items.map((it) => (
                <details key={it.p} className="ay-item">
                  <summary>{it.p}</summary>
                  <p>{it.r}</p>
                </details>
              ))}
            </section>
          ))}
          <section className="ay-contacto">
            <h2>¿No encontrás lo que buscás?</h2>
            <p>Escribinos acá y te respondemos a tu mail lo antes posible.</p>
            <Consulta />
          </section>
        </div>
      </div>
    </main>
  );
}
