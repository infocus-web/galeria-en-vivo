import { adminPorCuenta, requireFotografo } from '@/lib/acceso';
import { db, publicUrl } from '@/lib/server';
import MenuPlataforma from '@/components/panel/MenuPlataforma';

export const dynamic = 'force-dynamic';

/**
 * Marco único de la plataforma: menú lateral (en el celular, barra abajo) para todas las secciones del fotógrafo
 * y, si es administrador, también las de la plataforma. Un solo ingreso, todo conectado.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const f = await requireFotografo();
  const admin = await adminPorCuenta();
  const sb = db();

  const { data: evs } = await sb.from('gv_events').select('id').eq('fotografo_id', f.id);
  const ids = (evs ?? []).map((e) => e.id as string);
  const [{ count: impresion }, { data: copias }, { count: pendientes }] = await Promise.all([
    ids.length
      ? sb.from('gv_print_orders').select('id', { count: 'exact', head: true }).in('event_id', ids).eq('status', 'pendiente')
      : Promise.resolve({ count: 0 }),
    sb.from('gv_ventas').select('copias').eq('fotografo_id', f.id).eq('estado', 'aprobado').neq('estado_copias', 'entregado'),
    admin ? sb.from('fotografos').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente') : Promise.resolve({ count: 0 }),
  ]);
  const pedidos = (impresion ?? 0) + (copias ?? []).filter((v) => Array.isArray(v.copias) && v.copias.length > 0).length;

  return (
    <div className="app">
      <MenuPlataforma
        estudio={f.nombre}
        logo={f.logo_path ? publicUrl(f.logo_path) : null}
        admin={admin}
        pedidos={pedidos}
        pendientes={pendientes ?? 0}
      />
      <div className="app-main">{children}</div>
    </div>
  );
}
