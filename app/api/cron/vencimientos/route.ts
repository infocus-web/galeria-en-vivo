import { albumStatus, fechaLarga, mailCliente, notifyPablo, pesos, purgeAlbum } from '@/lib/album';
import { countPhotos, db, getPhotos, siteUrl, type EventRow } from '@/lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Corre una vez por día (vercel.json). Manda los avisos de vencimiento y,
 * terminado el período de gracia, borra las fotos.
 */
export async function GET(req: Request) {
  const auth = req.headers.get('authorization') || '';
  const ok =
    (process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`) ||
    (process.env.ADMIN_PASSWORD && auth === `Bearer ${process.env.ADMIN_PASSWORD}`);
  if (!ok) return new Response('No autorizado', { status: 401 });

  const sb = db();
  const { data } = await sb.from('gv_events').select('*').is('archived_at', null);
  const log: string[] = [];

  for (const ev of (data ?? []) as EventRow[]) {
    const st = albumStatus(ev);
    const sent = new Set(ev.reminders_sent ?? []);
    const precios = `${pesos(ev.price_month ?? 5000)} por mes o ${pesos(ev.price_year ?? 45000)} por año`;
    let key: string | null = null;
    let subject = '';
    let parrafos: string[] = [];

    if (st.diasBorrado <= 0) {
      await purgeAlbum(ev.id);
      log.push(`${ev.slug}: borrado`);
      continue;
    }
    // Avisos que no son de vencimiento: «ya están todas las fotos» y «no enviaste el pedido de impresión»
    const extra = await avisosExtra(ev, st.dias, st.vence, sent);
    if (extra.length) {
      extra.forEach((k) => sent.add(k));
      await sb.from('gv_events').update({ reminders_sent: [...sent] }).eq('id', ev.id);
      log.push(`${ev.slug}: ${extra.join(', ')}`);
    }
    if (st.dias <= 0 && st.diasBorrado <= 7 && !sent.has('borra7')) {
      key = 'borra7';
      subject = `Último aviso: tus fotos se borran el ${fechaLarga(st.borra)}`;
      parrafos = [
        `Tu álbum <b>${ev.name}</b> venció y las fotos se van a borrar definitivamente el <b>${fechaLarga(st.borra)}</b>.`,
        `Si no querés pagar, entrá a tu panel y <b>descargá gratis todas tus fotos en HD</b> antes de esa fecha. Si preferís que siga online, podés renovarlo (${precios}).`,
      ];
    } else if (st.dias <= 0 && !sent.has('vencido')) {
      key = 'vencido';
      subject = `Tu álbum «${ev.name}» venció`;
      parrafos = [
        `La galería online de <b>${ev.name}</b> ya no está visible para los invitados.`,
        `Tus fotos se guardan hasta el <b>${fechaLarga(st.borra)}</b>. Hasta esa fecha podés <b>descargarlas gratis en HD</b> desde tu panel, sin pagar nada. Si preferís que vuelva a estar online, podés renovarlo (${precios}).`,
      ];
    } else {
      for (const d of [1, 7, 15]) {
        if (st.dias > 0 && st.dias <= d && !sent.has(`d${d}`)) {
          key = `d${d}`;
          subject = d === 1 ? `Tu álbum «${ev.name}» vence mañana` : `Tu álbum «${ev.name}» vence en ${d} días`;
          parrafos = [
            `La galería online de <b>${ev.name}</b> vence el <b>${fechaLarga(st.vence)}</b>.`,
            `Si no querés pagar nada, entrá a tu panel y <b>descargá gratis todas tus fotos en HD</b> antes de esa fecha. Si querés que siga online para los invitados, podés renovarla por ${precios}.`,
          ];
          break;
        }
      }
    }
    if (!key) continue;
    await mailCliente(ev, subject, parrafos);
    // marca también los avisos anteriores, para no mandar varios juntos
    const marcar = key === 'd1' ? ['d1', 'd7', 'd15'] : key === 'd7' ? ['d7', 'd15'] : key === 'borra7' ? ['borra7', 'vencido', 'd1', 'd7', 'd15'] : key === 'vencido' ? ['vencido', 'd1', 'd7', 'd15'] : [key];
    await sb.from('gv_events').update({ reminders_sent: [...new Set([...sent, ...marcar])] }).eq('id', ev.id);
    log.push(`${ev.slug}: ${key}`);
  }
  await avisoEspacio(log);
  return Response.json({ ok: true, log });
}

const HORA = 60 * 60 * 1000;

/**
 * Avisos al cliente que no son de vencimiento (solo si el evento tiene mail del cliente):
 * - «listas»: el día después del evento (la última foto se subió hace entre 12 y 72 horas),
 *   le cuenta que ya están todas y qué puede hacer desde su panel.
 * - «imprimir:AAAA-MM-DD»: tiene fotos elegidas para imprimir y no las mandó al laboratorio.
 *   Se manda una vez por selección: vuelve a poder mandarse después de cada pedido enviado.
 * Devuelve las claves que hay que marcar como enviadas.
 */
async function avisosExtra(ev: EventRow, dias: number, vence: Date, sent: Set<string>) {
  if (!ev.client_email || dias <= 0) return [];
  const marcar: string[] = [];
  const galeria = `${siteUrl()}/e/${ev.slug}`;

  // En los eventos en venta no va: el texto ofrece bajar las fotos gratis y ahí los invitados las compran
  if (ev.modo !== 'venta' && !sent.has('listas')) {
    const [ultima] = await getPhotos(ev.id, { limit: 1, includeHidden: true });
    const hace = ultima ? Date.now() - new Date(ultima.created_at).getTime() : 0;
    if (ultima && hace >= 12 * HORA && hace <= 72 * HORA) {
      const total = await countPhotos(ev.id);
      await mailCliente(ev, `Ya están todas las fotos de «${ev.name}»`, [
        `¡Ya están online las <b>${total} fotos</b> de <b>${ev.name}</b>!`,
        `Desde tu galería podés verlas todas, ocultar las que no quieras mostrar, elegir cuáles imprimir y <b>descargarlas gratis en HD</b>.`,
        `Compartí este link con tus invitados para que las vean y se las lleven: <a href="${galeria}">${galeria.replace(/^https?:\/\//, '')}</a>`,
        `El álbum queda online hasta el <b>${fechaLarga(vence)}</b>.`,
      ]);
      marcar.push('listas');
    }
  }

  const { count: elegidas } = await db()
    .from('gv_photos')
    .select('id', { count: 'exact', head: true })
    .eq('event_id', ev.id)
    .eq('to_print', true);
  if (elegidas) {
    const ultimoAviso = [...sent].filter((k) => k.startsWith('imprimir:')).sort().pop()?.slice(9) ?? '';
    const ultimoPedido = ev.print_sent_at ? ev.print_sent_at.slice(0, 10) : '';
    if (!ultimoAviso || (ultimoPedido && ultimoPedido > ultimoAviso)) {
      await mailCliente(ev, `Tenés ${elegidas === 1 ? '1 foto elegida' : `${elegidas} fotos elegidas`} para imprimir`, [
        `En <b>${ev.name}</b> elegiste <b>${elegidas === 1 ? '1 foto' : `${elegidas} fotos`}</b> para imprimir, pero todavía no enviaste el pedido al laboratorio.`,
        `Entrá a tu galería, revisá el resumen y tocá <b>«Enviar al laboratorio»</b>. Si todavía lo estás armando, no te preocupes: la selección queda guardada.`,
      ]);
      marcar.push(`imprimir:${new Date().toISOString().slice(0, 10)}`);
    }
  }
  return marcar;
}

/** Espacio incluido en el plan Pro de Supabase (GB) y desde qué porcentaje se avisa. */
const ESPACIO_GB = 100;
const AVISO_PCT = 70;

/**
 * Aviso a Pablo del espacio que ocupan las fotos: un resumen el día 1 de cada mes y, si pasa del
 * AVISO_PCT % de lo incluido, todos los días hasta que baje. El tráfico se ve en el panel de Supabase.
 */
async function avisoEspacio(log: string[]) {
  const { data, error } = await db().rpc('uso_almacenamiento');
  if (error || data === null) return;
  const gb = Number(data) / 1024 ** 3;
  const pct = Math.round((gb / ESPACIO_GB) * 100);
  log.push(`espacio: ${gb.toFixed(1)} GB (${pct}%)`);
  const alto = pct >= AVISO_PCT;
  if (!alto && new Date().getUTCDate() !== 1) return;
  await notifyPablo(
    alto ? `Fotos en vivo: el espacio está al ${pct}%` : `Fotos en vivo: espacio usado este mes (${pct}%)`,
    `Las fotos ocupan ${gb.toFixed(1)} GB de los ${ESPACIO_GB} GB incluidos en el plan (${pct}%).` +
      (alto ? '\n\nConviene revisar los eventos online o subir el límite de eventos del plan Gratis.' : '') +
      '\n\nEl tráfico (lo que miran los invitados) se ve en el panel de Supabase → Usage.',
  );
}
