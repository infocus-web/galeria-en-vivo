import 'server-only';
import type { Fotografo } from '@/lib/acceso';
import { albumStatus } from '@/lib/album';
import { estadoConexion } from '@/lib/mp';
import { db, publicUrl, siteUrl, type EventRow } from '@/lib/server';

export type EventoInicio = {
  id: string;
  nombre: string;
  subtitulo: string | null;
  link: string;
  portada: string | null;
  fotos: number;
  pedidos: number;
  visible: boolean;
  modo: 'ver' | 'libre' | 'venta';
  estado: ReturnType<typeof albumStatus>;
  creado: string;
};

export type Paso = { id: string; titulo: string; detalle: string; hecho: boolean; href: string; accion: string };

/** Todo lo que muestra el inicio del fotógrafo: sus eventos con portada, los números y los primeros pasos. */
export async function datosInicio(f: Fotografo) {
  const sb = db();
  const [{ data: evs }, mp, { data: ventas }] = await Promise.all([
    sb.from('gv_events').select('*').eq('fotografo_id', f.id).order('created_at', { ascending: false }),
    estadoConexion(f.id),
    sb.from('gv_ventas').select('total,comision,pagado_at').eq('fotografo_id', f.id).eq('estado', 'aprobado'),
  ]);
  const eventos = (evs ?? []) as EventRow[];

  const lista: EventoInicio[] = await Promise.all(
    eventos.map(async (e) => {
      const [{ count: fotos }, { count: pedidos }, { data: ultima }] = await Promise.all([
        sb.from('gv_photos').select('id', { count: 'exact', head: true }).eq('event_id', e.id),
        sb.from('gv_print_orders').select('id', { count: 'exact', head: true }).eq('event_id', e.id).eq('status', 'pendiente'),
        e.cover_path
          ? Promise.resolve({ data: null })
          : sb.from('gv_photos').select('thumb_path').eq('event_id', e.id).eq('hidden', false).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ]);
      const portada = e.cover_path ? publicUrl(e.cover_path) : ultima?.thumb_path ? publicUrl(ultima.thumb_path as string) : null;
      return {
        id: e.id,
        nombre: e.name,
        subtitulo: e.subtitle,
        link: `${siteUrl()}/e/${e.slug}`,
        portada,
        fotos: fotos ?? 0,
        pedidos: pedidos ?? 0,
        visible: e.active,
        modo: e.modo ?? 'libre',
        estado: albumStatus(e),
        creado: e.created_at,
      };
    })
  );

  // Números: lo vendido es neto de la comisión de la plataforma
  const inicioMes = new Date();
  inicioMes.setDate(1);
  inicioMes.setHours(0, 0, 0, 0);
  const vs = (ventas ?? []) as { total: number; comision: number; pagado_at: string | null }[];
  const delMes = vs.filter((v) => v.pagado_at && new Date(v.pagado_at) >= inicioMes);
  const numeros = {
    eventos: lista.filter((e) => e.estado.estado !== 'archivado').length,
    fotos: lista.reduce((s, e) => s + e.fotos, 0),
    vendidoMes: delMes.reduce((s, v) => s + v.total - v.comision, 0),
    comprasMes: delMes.length,
    pedidos: lista.reduce((s, e) => s + e.pedidos, 0),
  };

  const conFotos = lista.find((e) => e.fotos > 0);
  const pasos: Paso[] = [
    {
      id: 'cobros',
      titulo: 'Conectá Mercado Pago',
      detalle: 'Obligatorio para crear eventos. Lo que vendas entra directo en tu cuenta.',
      hecho: mp.conectado,
      href: '/panel/estudio#mercadopago',
      accion: 'Conectar',
    },
    {
      id: 'estudio',
      titulo: 'Completá tu estudio',
      detalle: 'Logo y WhatsApp aparecen al pie de cada galería.',
      hecho: !!(f.logo_path && f.whatsapp),
      href: '/panel/estudio',
      accion: 'Completar',
    },
    {
      id: 'evento',
      titulo: 'Creá tu primer evento',
      detalle: 'Le ponés nombre y ya tenés el QR para los invitados.',
      hecho: lista.length > 0,
      href: '#nuevo-evento',
      accion: 'Crear',
    },
    {
      id: 'fotos',
      titulo: 'Subí las primeras fotos',
      detalle: 'Arrastrándolas o vigilando la carpeta donde exportás.',
      hecho: !!conFotos,
      href: lista[0] ? `/panel/eventos/${lista[0].id}` : '#nuevo-evento',
      accion: 'Subir',
    },
  ];

  return { eventos: lista, numeros, pasos, mpConectado: mp.conectado };
}
