'use server';

import { Resend } from 'resend';
import { db } from '@/lib/server';

export type EstadoConsulta = { error?: string; ok?: boolean } | null;

const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? '').trim().slice(0, max);

/** Consulta desde el formulario del portfolio: queda en el panel y le llega por correo al fotógrafo. */
export async function enviarConsulta(fotografoId: string, _: EstadoConsulta, f: FormData): Promise<EstadoConsulta> {
  // Trampa para robots: un campo oculto que una persona nunca completa
  if (t(f, 'web')) return { ok: true };
  // Muy rápido para ser una persona (menos de 3 segundos desde que se abrió la página)
  const desde = Number(f.get('t0') || 0);
  if (desde && Date.now() - desde < 3000) return { ok: true };

  const nombre = t(f, 'nombre', 100);
  const email = t(f, 'email', 120);
  const telefono = t(f, 'telefono', 40);
  const servicio = t(f, 'servicio', 80);
  const fecha = t(f, 'fecha', 10);
  const mensaje = t(f, 'mensaje', 2000);
  if (!nombre) return { error: 'Escribí tu nombre.' };
  if (!email && !telefono) return { error: 'Dejá un WhatsApp o un correo para que te pueda responder.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el correo: parece incompleto.' };
  if (telefono && telefono.replace(/\D/g, '').length < 8) return { error: 'Revisá el WhatsApp: parece incompleto.' };
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { error: 'La fecha no es válida.' };

  const sb = db();
  const { data: foto } = await sb.from('fotografos').select('id,nombre,email,estado').eq('id', fotografoId).maybeSingle();
  if (!foto || foto.estado === 'suspendido') return { error: 'No se pudo enviar.' };

  // Freno simple contra abusos: como mucho 20 consultas por hora para el mismo estudio
  const { count } = await sb
    .from('gv_consultas')
    .select('id', { count: 'exact', head: true })
    .eq('fotografo_id', fotografoId)
    .gte('creado_en', new Date(Date.now() - 3600_000).toISOString());
  if ((count ?? 0) >= 20) return { error: 'Recibimos muchas consultas seguidas. Probá más tarde o escribí por WhatsApp.' };

  const { error } = await sb.from('gv_consultas').insert({
    fotografo_id: fotografoId,
    nombre,
    email: email || null,
    telefono: telefono || null,
    servicio: servicio || null,
    fecha_evento: fecha || null,
    mensaje: mensaje || null,
  });
  if (error) return { error: 'No se pudo enviar. Probá de nuevo o escribí por WhatsApp.' };

  const key = process.env.RESEND_API_KEY;
  if (key && foto.email) {
    try {
      await new Resend(key).emails.send({
        from: process.env.PRINT_FROM_EMAIL || 'Galería en vivo <galeria@halofineartlab.com>',
        to: [foto.email as string],
        ...(email ? { replyTo: email } : {}),
        subject: `Nueva consulta desde tu web · ${nombre}${servicio ? ` · ${servicio}` : ''}`,
        text:
          `${nombre} te escribió desde tu portfolio.\n\n` +
          (servicio ? `Servicio: ${servicio}\n` : '') +
          (fecha ? `Fecha: ${new Date(`${fecha}T12:00:00`).toLocaleDateString('es-AR')}\n` : '') +
          (telefono ? `WhatsApp: ${telefono}\n` : '') +
          (email ? `Correo: ${email}\n` : '') +
          (mensaje ? `\n${mensaje}\n` : '') +
          `\nLa ves también en tu panel: Portfolio → Consultas.`,
      });
    } catch {}
  }
  return { ok: true };
}
