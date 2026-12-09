'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { db } from '@/lib/server';
import { cuentaPorMail } from '@/lib/editor-email';
import { estiloDe } from '@/lib/estilos';
import { COOKIE, anotarAlta, licenciaVigente, planEditor } from '@/lib/editor-venta';
import { baseDe } from '../datos';
import { crearState, leerState, origen } from '@/lib/mp';

export type EstadoPrueba = { error?: string } | null;

const t = (f: FormData, k: string, max = 200) => String(f.get(k) ?? '').trim().slice(0, max);

/** Comprueba correo y contraseña con Supabase Auth; devuelve el id de la cuenta o null. */
async function ingresar(email: string, password: string) {
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  return error ? null : (data.user?.id ?? null);
}

/** Recuerda la cuenta por 30 minutos (cookie firmada), para la vuelta de Mercado Pago y la descarga. */
async function recordar(uid: string) {
  (await cookies()).set(COOKIE, crearState(uid), { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60, path: '/' }); // 7 días: alcanza para pagar con calma en Mercado Pago y volver
}

/** Crea la cuenta (o entra con una existente) y manda a Mercado Pago a activar la prueba gratis. */
export async function empezarPrueba(slug: string, _: EstadoPrueba, f: FormData): Promise<EstadoPrueba> {
  if (t(f, 'web')) return null; // trampa para robots
  const editor = estiloDe(slug)?.editor;
  if (!editor?.venta) return { error: 'La venta no está disponible.' };
  const nombre = t(f, 'nombre', 100);
  const email = t(f, 'email', 120).toLowerCase();
  const password = String(f.get('password') ?? '');
  if (!nombre) return { error: 'Escribí tu nombre.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisá el correo: parece incompleto.' };
  if (password.length < 8) return { error: 'La contraseña tiene que tener al menos 8 caracteres.' };

  const { data: creada, error } = await db().auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { nombre, after_raw: true } });
  let uid = creada?.user?.id ?? null;
  if (error) {
    // Ya tenía cuenta: entra con su contraseña
    uid = await ingresar(email, password);
    if (!uid) {
      // Cuenta creada desde el programa que nunca se confirmó: vale la contraseña nueva
      const previa = await cuentaPorMail(email);
      if (previa && !previa.email_confirmed_at) {
        await db().auth.admin.updateUserById(previa.id, { password, email_confirm: true });
        uid = previa.id;
      } else {
        return { error: 'Ese correo ya tiene cuenta y la contraseña no coincide. Si no te acordás, tocá «¿Olvidaste tu contraseña?».' };
      }
    }
  }
  if (creada?.user?.id) await anotarAlta(creada.user.id, await headers(), 'web');
  await recordar(uid!);
  // Ya tiene la licencia al día (por ejemplo, se suscribió y vuelve a entrar): a descargar, no a pagar de nuevo
  if ((await licenciaVigente(uid!))?.ok) redirect(`${await baseDe(slug)}/editor/listo`);
  // Ya tiene una suscripción en curso: otra suscripción en Mercado Pago se cobraría en el acto (la prueba es una sola vez).
  // No se lo manda a pagar de nuevo: en la página de descarga ve el estado de su cuenta.
  const { count } = await db()
    .from('editor_suscripciones')
    .select('mp_preapproval_id', { count: 'exact', head: true })
    .eq('user_id', uid!)
    .in('estado', ['authorized', 'pending']);
  if (count) redirect(`${await baseDe(slug)}/editor/listo`);

  const base = (await origen()) + (await baseDe(slug));
  let url: string;
  try {
    const plan = await planEditor({ nombre: editor.nombre, precio: editor.venta.precio, diasPrueba: editor.venta.diasPrueba, volver: `${base}/editor/listo` });
    url = plan.url;
  } catch (e) {
    console.error('plan editor', e);
    return { error: 'No pudimos conectar con Mercado Pago. Probá de nuevo en un rato.' };
  }
  redirect(url);
}

/** Suscripción sin prueba gratis (para quien ya usó la prueba con otra cuenta o la misma tarjeta). */
export async function suscribirSinPrueba(slug: string) {
  const editor = estiloDe(slug)?.editor;
  const cookie = (await cookies()).get(COOKIE)?.value;
  if (!editor?.venta || !cookie || !leerState(cookie)) redirect(`${await baseDe(slug)}/editor#precio`);
  const base = (await origen()) + (await baseDe(slug));
  const plan = await planEditor({ nombre: editor.nombre, precio: editor.venta.precio, diasPrueba: 0, volver: `${base}/editor/listo` });
  redirect(plan.url);
}

/** Para volver a descargar: entra con la cuenta y vuelve a la página de descarga. */
export async function entrarParaDescargar(slug: string, preapprovalId: string | null, _: EstadoPrueba, f: FormData): Promise<EstadoPrueba> {
  const email = t(f, 'email', 120).toLowerCase();
  const password = String(f.get('password') ?? '');
  const uid = email && password ? await ingresar(email, password) : null;
  if (!uid) return { error: 'El correo o la contraseña no coinciden. Si no te acordás, tocá «¿Olvidaste tu contraseña?».' };
  await recordar(uid);
  // Volvió de Mercado Pago sin la sesión (otro navegador o la app): al entrar se engancha la suscripción
  const pre = preapprovalId && /^[\w-]{6,64}$/.test(preapprovalId) ? `?preapproval_id=${encodeURIComponent(preapprovalId)}` : '';
  redirect(`${await baseDe(slug)}/editor/listo${pre}`);
}
