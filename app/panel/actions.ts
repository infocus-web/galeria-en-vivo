'use server';

import { revalidatePath } from 'next/cache';
import { requireFotografo } from '@/lib/acceso';
import { BUCKET, db } from '@/lib/server';
import { normalizarRed } from '@/lib/redes';

export type EstadoEstudio = { error?: string; ok?: boolean } | null;

const texto = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

/** Datos del estudio: se muestran como crédito en las galerías de sus eventos. */
export async function actualizarEstudio(_: EstadoEstudio, f: FormData): Promise<EstadoEstudio> {
  const yo = await requireFotografo();

  const nombre = texto(f, 'nombre');
  const slug = texto(f, 'slug').toLowerCase();
  const whatsapp = texto(f, 'whatsapp');
  const color = texto(f, 'color_marca');

  if (!nombre) return { error: 'El nombre del estudio no puede quedar vacío.' };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    return { error: 'El link solo puede tener letras sin acentos, números y guiones (por ejemplo: estudio-luz).' };
  if (color && !/^#[0-9A-Fa-f]{6}$/.test(color)) return { error: 'El color no es válido.' };
  if (whatsapp && whatsapp.replace(/\D/g, '').length < 8) return { error: 'Revisá el WhatsApp: parece incompleto.' };
  const red = normalizarRed(texto(f, 'instagram'));
  if (red.error) return { error: red.error };

  // Solo estos campos: estado, plan y comisión los maneja el admin
  const patch: Record<string, unknown> = {
    nombre,
    slug,
    whatsapp: whatsapp || null,
    instagram: red.valor,
    instagram_en_galeria: !!red.valor && f.get('instagram_en_galeria') === 'on',
    color_marca: color || null,
  };

  const logo = f.get('logo');
  if (logo instanceof File && logo.size > 0) {
    if (!logo.type.startsWith('image/')) return { error: 'El logo tiene que ser una imagen (PNG, SVG o JPG).' };
    if (logo.size > 2 * 1024 * 1024) return { error: 'El logo es muy pesado: usá uno de menos de 2 MB.' };
    const ext = (logo.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    // fotografos.logo_path lo usa solo la galería: guarda una ruta del bucket galeria-vivo
    const path = `estudios/${yo.id}-${Date.now()}.${ext}`;
    const { error } = await db()
      .storage.from(BUCKET)
      .upload(path, logo, { contentType: logo.type, cacheControl: '31536000', upsert: false });
    if (error) return { error: `No se pudo subir el logo: ${error.message}` };
    patch.logo_path = path;
  } else if (f.get('quitar_logo') === 'on') {
    patch.logo_path = null;
  }

  const { error } = await db().from('fotografos').update(patch).eq('id', yo.id);
  if (error) {
    if (error.code === '23505') return { error: 'Ese link ya lo usa otro estudio. Probá con otro.' };
    return { error: 'No se pudo guardar. Probá de nuevo.' };
  }
  // Si cambió el logo, el anterior ya no se usa
  if ('logo_path' in patch && yo.logo_path) await db().storage.from(BUCKET).remove([yo.logo_path]);

  revalidatePath('/panel', 'layout');
  return { ok: true };
}

/** Desvincula la cuenta de Mercado Pago del estudio. Los eventos en venta dejan de poder cobrar hasta que la vuelva a conectar. */
export async function desconectarMP() {
  const yo = await requireFotografo();
  const { desconectar } = await import('@/lib/mp');
  await desconectar(yo.id);
  revalidatePath('/panel/estudio');
}

export type EstadoConsulta = { error?: string; ok?: boolean } | null;

/** Consulta desde Ayuda: llega por mail a Infocus, con el mail del fotógrafo para responderle directo. */
export async function enviarConsulta(_: EstadoConsulta, f: FormData): Promise<EstadoConsulta> {
  const yo = await requireFotografo();
  const mensaje = texto(f, 'mensaje').slice(0, 4000);
  if (mensaje.length < 5) return { error: 'Escribí tu consulta.' };
  const destino = (process.env.PRINT_NOTIFY_EMAIL || '').split(',').map((s) => s.trim()).filter(Boolean);
  const key = process.env.RESEND_API_KEY;
  if (!key || !destino.length) return { error: 'No se pudo enviar ahora. Probá más tarde.' };
  const esc = (t: string) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  try {
    const { Resend } = await import('resend');
    const { error } = await new Resend(key).emails.send({
      from: process.env.PRINT_FROM_EMAIL || 'Galería en vivo <galeria@halofineartlab.com>',
      to: destino,
      replyTo: yo.email,
      subject: `Consulta de ${yo.nombre} · Fotos en vivo`,
      html: `<p><b>${esc(yo.nombre)}</b> (${esc(yo.email)}${yo.whatsapp ? ` · WhatsApp ${esc(yo.whatsapp)}` : ''}) escribió desde Ayuda:</p><p style="white-space:pre-wrap">${esc(mensaje)}</p><p style="color:#888">Respondé este mail y le llega directo.</p>`,
    });
    if (error) return { error: 'No se pudo enviar. Probá de nuevo en un rato.' };
  } catch {
    return { error: 'No se pudo enviar. Probá de nuevo en un rato.' };
  }
  return { ok: true };
}
