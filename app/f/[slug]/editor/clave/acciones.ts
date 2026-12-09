'use server';

import { createClient } from '@supabase/supabase-js';
import { db } from '@/lib/server';
import { cuentaPorMail, mandarEmailClave } from '@/lib/editor-email';

export type EstadoClave = { error?: string; ok?: string } | null;

/** Manda el email para elegir una contraseña nueva. Siempre responde lo mismo (no revela si el email tiene cuenta). */
export async function pedirClave(_: EstadoClave, f: FormData): Promise<EstadoClave> {
  if (String(f.get('web') ?? '')) return null; // trampa para robots
  const email = String(f.get('email') ?? '').trim().toLowerCase().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el email: parece incompleto.' };
  const listo = { ok: `Si ${email} tiene cuenta de After RAW, te llega un email para elegir una contraseña nueva. Fijate también en Spam o Promociones.` };
  if (!(await cuentaPorMail(email))) return listo;
  try {
    await mandarEmailClave(email);
  } catch (e) {
    console.error('email clave after raw', e);
    return { error: 'No se pudo mandar el email. Probá de nuevo en un rato.' };
  }
  return listo;
}

/** Con el enlace del email: guarda la contraseña nueva (y deja la cuenta confirmada). */
export async function guardarClave(token: string, _: EstadoClave, f: FormData): Promise<EstadoClave> {
  const clave = String(f.get('password') ?? '');
  const otra = String(f.get('password2') ?? '');
  if (clave.length < 8) return { error: 'La contraseña tiene que tener al menos 8 caracteres.' };
  if (clave !== otra) return { error: 'Las dos contraseñas no coinciden.' };
  if (!/^[\w-]{10,200}$/.test(token)) return { error: 'Este enlace no sirve. Pedí uno nuevo.' };
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.verifyOtp({ token_hash: token, type: 'recovery' });
  if (error || !data.user) return { error: 'Este enlace ya se usó o venció. Pedí uno nuevo más abajo.' };
  const r = await db().auth.admin.updateUserById(data.user.id, { password: clave, email_confirm: true });
  if (r.error) return { error: 'No se pudo guardar. Probá de nuevo.' };
  return { ok: 'Listo, ya tenés tu contraseña nueva. Usala para iniciar sesión en Lightroom o para descargar el instalador.' };
}
