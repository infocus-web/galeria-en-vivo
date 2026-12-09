'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseSesion } from '@/lib/supabase/server';
import { normalizarRed } from '@/lib/redes';
import { db, siteUrl } from '@/lib/server';
import { notifyPablo } from '@/lib/album';

export type EstadoCuenta = { error?: string; ok?: string } | null;

// Supabase identifica cada error con un código fijo; los textos en inglés pueden cambiar.
const MENSAJES: Record<string, string> = {
  user_already_exists: 'Ya hay una cuenta con ese mail. Probá ingresar.',
  email_exists: 'Ya hay una cuenta con ese mail. Probá ingresar.',
  invalid_credentials: 'El mail o la contraseña no coinciden.',
  email_not_confirmed: 'Todavía no confirmaste tu mail. Revisá tu casilla (y la carpeta de spam).',
  weak_password: 'La contraseña es muy débil. Usá al menos 8 caracteres.',
  over_email_send_rate_limit: 'Hubo demasiados intentos seguidos. Esperá unos minutos y probá de nuevo.',
  over_request_rate_limit: 'Hubo demasiados intentos seguidos. Esperá unos minutos y probá de nuevo.',
};

const traducir = (e: { code?: string }) => (e.code && MENSAJES[e.code]) || 'Algo salió mal. Probá de nuevo en un momento.';
const texto = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

async function urlDelSitio() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  return `${h.get('x-forwarded-proto') ?? 'https'}://${host}`;
}

export async function registrarse(_: EstadoCuenta, f: FormData): Promise<EstadoCuenta> {
  const nombre = texto(f, 'nombre');
  const email = texto(f, 'email').toLowerCase();
  const whatsapp = texto(f, 'whatsapp');
  const password = String(f.get('password') ?? '');

  if (!nombre) return { error: 'Poné el nombre de tu estudio.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el mail: no parece válido.' };
  if (password.length < 8) return { error: 'La contraseña tiene que tener al menos 8 caracteres.' };
  const red = normalizarRed(texto(f, 'instagram'));
  if (red.error) return { error: red.error };

  // El trigger crear_fotografo_al_registrarse crea la fila en fotografos (ya habilitada: no hay revisión manual)
  const { data, error } = await (await supabaseSesion()).auth.signUp({
    email,
    password,
    options: { data: { nombre, whatsapp }, emailRedirectTo: `${await urlDelSitio()}/auth/callback` },
  });
  if (error) return { error: traducir(error) };
  // Mail ya registrado: Supabase responde ok sin mandar nada y devuelve el usuario sin identidades
  if (data.user && !data.user.identities?.length)
    return { error: 'Ya hay una cuenta con ese mail. Ingresá con tu contraseña (es la misma del marketplace).' };
  // El trigger no conoce este dato: se guarda aparte, sobre la fila que acaba de crear
  if (data.user && red.valor) await db().from('fotografos').update({ instagram: red.valor }).eq('id', data.user.id);
  // Aviso a Pablo de cada alta nueva (si el mail falla, el registro sigue igual)
  if (data.user) {
    const datos = [`Mail: ${email}`, whatsapp && `WhatsApp: ${whatsapp}`, red.valor && `Instagram o web: ${red.valor}`].filter(Boolean);
    await notifyPablo(
      `Nuevo fotógrafo: ${nombre}`,
      `${nombre} se registró en Fotos en vivo.\n${datos.join('\n')}\n\nSi hace falta suspenderlo: ${siteUrl()}/admin/fotografos`,
    );
  }
  if (data.session) redirect('/panel');
  return { ok: `Te mandamos un mail a ${email}. Abrilo y tocá el link para confirmar la cuenta.` };
}

export async function ingresar(_: EstadoCuenta, f: FormData): Promise<EstadoCuenta> {
  const email = texto(f, 'email').toLowerCase();
  const password = String(f.get('password') ?? '');
  if (!email || !password) return { error: 'Completá el mail y la contraseña.' };

  const { error } = await (await supabaseSesion()).auth.signInWithPassword({ email, password });
  if (error) return { error: traducir(error) };
  redirect('/panel');
}

export async function salir() {
  await (await supabaseSesion()).auth.signOut({ scope: 'local' }); // solo esta sesión: no cierra el programa en Lightroom
  redirect('/ingresar');
}

/** Manda el link para elegir una contraseña nueva. Siempre responde lo mismo (no revela si el mail existe). */
export async function pedirRecuperacion(_: EstadoCuenta, f: FormData): Promise<EstadoCuenta> {
  const email = texto(f, 'email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el mail: no parece válido.' };

  const { error } = await (await supabaseSesion()).auth.resetPasswordForEmail(email, {
    redirectTo: `${await urlDelSitio()}/auth/callback?next=/nueva-clave`,
  });
  if (error?.code?.startsWith('over_')) return { error: traducir(error) };
  return { ok: `Si ${email} tiene cuenta, te llega un mail con un link para elegir una contraseña nueva. Abrilo en este mismo navegador.` };
}

/** Guarda la contraseña nueva (la sesión viene del link del mail). */
export async function nuevaClave(_: EstadoCuenta, f: FormData): Promise<EstadoCuenta> {
  const password = String(f.get('password') ?? '');
  if (password.length < 8) return { error: 'La contraseña tiene que tener al menos 8 caracteres.' };
  if (password !== String(f.get('repetir') ?? '')) return { error: 'Las dos contraseñas no coinciden.' };

  const { error } = await (await supabaseSesion()).auth.updateUser({ password });
  if (error) {
    if (error.code === 'same_password') return { error: 'Es igual a la anterior: elegí otra.' };
    return { error: traducir(error) };
  }
  redirect('/panel');
}
