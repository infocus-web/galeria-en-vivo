import type { Metadata } from 'next';
import Link from 'next/link';
import { requireFotografo } from '@/lib/acceso';
import { db } from '@/lib/server';
import ClaveCliente from './ClaveCliente';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Clientes · Fotos en vivo' };

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });

type Ev = { id: string; name: string; created_at: string; client_user: string | null; client_pass_hash: string | null; client_email: string | null };

/**
 * 13/12/2026 (Pablo): las cuentas de tus clientes y sus eventos. El cliente entra en /cliente con usuario y clave
 * y ve juntos los eventos que tienen el mismo usuario y la misma clave.
 */
export default async function Clientes() {
  const f = await requireFotografo();
  const { data } = await db()
    .from('gv_events')
    .select('id,name,created_at,client_user,client_pass_hash,client_email')
    .eq('fotografo_id', f.id)
    .order('created_at', { ascending: false });
  const eventos = (data ?? []) as Ev[];

  // Un cliente por usuario (sin distinguir mayúsculas, como en el ingreso)
  const clientes = new Map<string, { usuario: string; eventos: Ev[]; mails: Set<string> }>();
  for (const e of eventos) {
    const u = (e.client_user || '').trim();
    if (!u) continue;
    const k = u.toLowerCase();
    const c = clientes.get(k) ?? { usuario: u, eventos: [], mails: new Set<string>() };
    c.eventos.push(e);
    if (e.client_email) c.mails.add(e.client_email);
    clientes.set(k, c);
  }
  const lista = [...clientes.values()].sort((a, b) => a.usuario.localeCompare(b.usuario, 'es'));
  const sinCuenta = eventos.filter((e) => !(e.client_user || '').trim());

  return (
    <main className="pn" data-theme="oscuro">
      <div className="pn-top">
        <div>
          <h1>Clientes</h1>
          <p className="app-bajada">
            Las cuentas con las que tus clientes entran a su galería en <b>fotosenvivo.com/cliente</b>. Cada cliente ve juntos los eventos que
            tienen el mismo usuario y la misma clave.
          </p>
        </div>
      </div>

      {lista.length === 0 ? (
        <div className="ini-vacio">
          <h3>Todavía no tenés clientes con cuenta</h3>
          <p>Abrí un evento y, en «Opciones», poné el usuario y la clave del cliente. Con eso entra a ver, ocultar o borrar fotos de su galería.</p>
          <Link className="btn" href="/panel/eventos">
            Ir a mis eventos
          </Link>
        </div>
      ) : (
        <section className="pd-seccion" aria-labelledby="cl-tit">
          <h2 id="cl-tit">
            Clientes <span className="ini-cuenta">{lista.length}</span>
          </h2>
          <ul className="pd-lista">
            {lista.map((c) => (
              <li key={c.usuario.toLowerCase()} className="pn-card pd-item">
                <div className="pd-cab">
                  <div>
                    <b>{c.usuario}</b>
                    <span>{[...c.mails].join(' · ') || 'Sin mail cargado'}</span>
                  </div>
                  <span className="pn-tag">
                    {c.eventos.length} {c.eventos.length === 1 ? 'evento' : 'eventos'}
                  </span>
                </div>
                <ul className="cl-eventos">
                  {c.eventos.map((e) => (
                    <li key={e.id}>
                      <Link href={`/panel/eventos/${e.id}`}>{e.name}</Link>
                      <span>{fecha(e.created_at)}</span>
                      {!e.client_pass_hash && <span className="pn-tag print">Sin clave</span>}
                    </li>
                  ))}
                </ul>
                <ClaveCliente usuario={c.usuario} eventos={c.eventos.map((e) => ({ id: e.id, name: e.name }))} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {sinCuenta.length > 0 && (
        <section className="pd-seccion" aria-labelledby="cl-sin">
          <h2 id="cl-sin">
            Eventos sin cuenta de cliente <span className="ini-cuenta">{sinCuenta.length}</span>
          </h2>
          <ul className="cl-eventos pn-card">
            {sinCuenta.map((e) => (
              <li key={e.id}>
                <Link href={`/panel/eventos/${e.id}`}>{e.name}</Link>
                <span>{fecha(e.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
