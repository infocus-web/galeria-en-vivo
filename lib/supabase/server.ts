import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

/**
 * Cliente con la sesión del fotógrafo (cookies de Supabase Auth).
 * Solo se usa para saber quién está conectado: los datos se siguen leyendo con db().
 */
export async function supabaseSesion() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // En un Server Component no se pueden escribir cookies: el middleware renueva la sesión.
        }
      },
    },
  });
}
