'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { Resend } from 'resend';
import { db, siteUrl } from '@/lib/server';
import { contratoPorCodigo } from '@/lib/contratos';

export type EstadoAceptar = { error?: string; ok?: boolean } | null;

const normDni = (s: string) => s.replace(/\D/g, '');

/** El cliente acepta el contrato desde el link: queda registrado con nombre, DNI, fecha, hora e IP. */
export async function aceptarContrato(codigo: string, _: EstadoAceptar, f: FormData): Promise<EstadoAceptar> {
  const c = await contratoPorCodigo(codigo);
  if (!c) return { error: 'No encontramos este contrato.' };
  if (c.estado === 'aceptado') return { ok: true };

  const nombre = String(f.get('nombre') ?? '').trim().slice(0, 120);
  const dni = String(f.get('dni') ?? '').trim().slice(0, 20);
  const uso = f.get('uso');
  if (nombre.split(/\s+/).length < 2) return { error: 'Escribí tu nombre y apellido completos.' };
  if (normDni(dni).length < 7) return { error: 'Revisá el DNI: parece incompleto.' };
  if (c.datos.cliente_dni && normDni(c.datos.cliente_dni) !== normDni(dni))
    return { error: 'El DNI no coincide con el del contrato. Si hay un error, avisale al fotógrafo.' };
  if (uso !== 'si' && uso !== 'no') return { error: 'Elegí si autorizás o no el uso de las fotos en el portfolio.' };
  if (f.get('acepto') !== 'on') return { error: 'Para aceptar, marcá que leíste el contrato.' };

  const h = await headers();
  const ip = (h.get('x-forwarded-for') || h.get('x-real-ip') || '').split(',')[0].trim() || null;
  const ahora = new Date().toISOString();

  // Solo si sigue pendiente: si se aceptó dos veces a la vez, vale la primera
  const { data, error } = await db()
    .from('gv_contratos')
    .update({
      estado: 'aceptado',
      aceptado_en: ahora,
      aceptado_nombre: nombre,
      aceptado_dni: dni,
      aceptado_ip: ip,
      aceptado_agente: (h.get('user-agent') || '').slice(0, 300),
      autoriza_uso: uso === 'si',
    })
    .eq('id', c.id)
    .eq('estado', 'pendiente')
    .select('id');
  if (error) return { error: 'No se pudo registrar la aceptación. Probá de nuevo en un momento.' };
  if (data?.length) await avisar(c.fotografo_id, c.codigo, c.numero, nombre, c.datos.cliente_email, uso === 'si');

  revalidatePath(`/contrato/${c.codigo}`);
  return { ok: true };
}

async function avisar(fotografoId: string, codigo: string, numero: string, cliente: string, emailCliente: string, autoriza: boolean) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return;
  const resend = new Resend(key);
  const from = process.env.PRINT_FROM_EMAIL || 'Galería en vivo <galeria@halofineartlab.com>';
  const link = `${siteUrl()}/contrato/${codigo}`;
  const { data: f } = await db().from('fotografos').select('nombre,email').eq('id', fotografoId).maybeSingle();

  if (f?.email)
    try {
      await resend.emails.send({
        from,
        to: [f.email as string],
        subject: `Contrato N.º ${numero} aceptado · ${cliente}`,
        text: `${cliente} aceptó el contrato N.º ${numero}.\n${autoriza ? 'Autorizó' : 'No autorizó'} usar las fotos en tu portfolio y redes.\n\nVer contrato: ${link}`,
      });
    } catch {}

  if (emailCliente)
    try {
      await resend.emails.send({
        from,
        to: [emailCliente],
        subject: `Tu contrato con ${(f?.nombre as string) || 'el fotógrafo'} · N.º ${numero}`,
        text: `¡Hola ${cliente.split(' ')[0]}! Quedó registrado que aceptaste el contrato N.º ${numero}.\n\nPodés verlo y descargarlo cuando quieras: ${link}`,
      });
    } catch {}
}
