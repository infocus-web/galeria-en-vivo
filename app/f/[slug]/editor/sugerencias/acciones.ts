'use server';

import { db } from '@/lib/server';
import { AVISOS, SITIO, cuentaPorMail, emailAfterRaw, enviarAfterRaw } from '@/lib/editor-email';

export type EstadoSugerencia = { error?: string; ok?: string } | null;

/** Guarda una sugerencia y le avisa por email a quien administra After RAW (responder le contesta al usuario). */
export async function enviarSugerencia(_: EstadoSugerencia, f: FormData): Promise<EstadoSugerencia> {
  if (String(f.get('web') ?? '')) return null; // trampa para robots
  const email = String(f.get('email') ?? '').trim().toLowerCase().slice(0, 120);
  const texto = String(f.get('texto') ?? '').trim().slice(0, 4000);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el email: parece incompleto.' };
  if (texto.length < 5) return { error: 'Contanos un poco más.' };

  const sb = db();
  const haceUnaHora = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await sb.from('editor_sugerencias').select('id', { count: 'exact', head: true }).eq('email', email).gte('creado', haceUnaHora);
  if ((count ?? 0) >= 5) return { error: 'Ya nos mandaste varias en la última hora. Probá más tarde.' };

  const cuenta = await cuentaPorMail(email);
  const { error } = await sb.from('editor_sugerencias').insert({ email, texto, origen: String(f.get('origen') ?? 'web').slice(0, 20), user_id: cuenta?.id ?? null });
  if (error) {
    console.error('sugerencia after raw', error);
    return { error: 'No se pudo enviar. Probá de nuevo en un rato.' };
  }
  try {
    await enviarAfterRaw(
      AVISOS(),
      `Sugerencia de ${email}`,
      emailAfterRaw({ kicker: 'Sugerencia nueva', titulo: `De ${email}`, texto, boton: 'Ver todas en el admin', link: `${SITIO}/admin`, pie: 'Si respondés este email, le contestás directo a quien la mandó.' }),
      `Sugerencia de ${email}:\n\n${texto}\n\nTodas: ${SITIO}/admin`,
      email,
    );
  } catch (e) {
    console.error('aviso sugerencia after raw', e);
  }
  return { ok: '¡Gracias! Leemos todas las sugerencias. Si hace falta, te respondemos a tu email.' };
}
