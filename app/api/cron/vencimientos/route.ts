import { albumStatus, fechaLarga, mailCliente, notifyPablo, pesos, purgeAlbum } from '@/lib/album';
import { db, siteUrl, type EventRow } from '@/lib/server';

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
      await notifyPablo(`Álbum borrado · ${ev.name}`, `Terminó el período de gracia y se borraron las fotos de «${ev.name}».\n\n${siteUrl()}/admin/${ev.id}`);
      log.push(`${ev.slug}: borrado`);
      continue;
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
  return Response.json({ ok: true, log });
}
