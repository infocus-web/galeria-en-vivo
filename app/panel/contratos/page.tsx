import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { estudioExtra } from '@/lib/portfolio';
import { contratosDe, pesos } from '@/lib/contratos';
import './contratos.css';
import FormTitular from './FormTitular';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Contratos · Fotos en vivo' };

export default async function Contratos() {
  const f = await requireFotografo();
  const [extra, lista] = await Promise.all([estudioExtra(f.id), contratosDe(f.id)]);
  const listo = !!extra.titular;

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Contratos</h1>
          <p className="app-bajada">Armá el contrato, mandale el link al cliente y queda aceptado online, con fecha y hora.</p>
        </div>
        {listo && (
          <Link href="/panel/contratos/nuevo" className="btn">
            Nuevo contrato
          </Link>
        )}
      </div>

      <section className="pn-card" style={{ marginBottom: 16 }}>
        <h2>{listo ? 'Quién firma los contratos' : 'Paso 1 · Tus datos para los contratos'}</h2>
        <FormTitular extra={extra} abierto={!listo} />
      </section>

      {listo && (
        <section className="pn-card">
          <h2>Tus contratos</h2>
          {lista.length === 0 ? (
            <p className="app-bajada">
              Todavía no armaste ninguno. Tocá <b>Nuevo contrato</b> para empezar.
            </p>
          ) : (
            <ul className="ctr-lista">
              {lista.map((c) => (
                <li key={c.id}>
                  <Link href={`/panel/contratos/${c.id}`}>
                    <span className="ctr-num">N.º {c.numero}</span>
                    <span className="ctr-cli">
                      <b>{c.datos.cliente}</b>
                      <small>
                        {c.datos.servicio}
                        {c.datos.fecha && ` · ${new Date(`${c.datos.fecha}T12:00:00`).toLocaleDateString('es-AR')}`}
                      </small>
                    </span>
                    <span className="ctr-monto">{pesos(c.datos.total)}</span>
                    <span className={`pn-tag${c.estado === 'aceptado' ? ' on' : ''}`}>{c.estado === 'aceptado' ? 'Aceptado' : 'Esperando al cliente'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  );
}
