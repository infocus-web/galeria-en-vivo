import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith('/admin')) return admin(req);
  return fotografos(req);
}

/** /admin: contraseña de respaldo; con cuenta de admin redirige a la plataforma unificada. */
async function admin(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith('/admin/login')) return NextResponse.next();

  const cookie = req.cookies.get(ADMIN_COOKIE)?.value;
  if (process.env.ADMIN_PASSWORD && cookie === (await adminToken())) return NextResponse.next();

  // Ingreso único: con sesión de cuenta, lo de /admin vive en la plataforma (/panel). Cada página vuelve a verificar.
  const conSesion = req.cookies.getAll().some((c) => c.name.startsWith('sb-') && c.name.includes('auth-token'));
  if (conSesion) {
    const destino = req.nextUrl.clone();
    const evento = req.nextUrl.pathname.match(/^\/admin\/([0-9a-f-]{36})(\/cartel)?/);
    destino.pathname = evento
      ? `/panel/eventos/${evento[1]}${evento[2] ?? ''}`
      : req.nextUrl.pathname.startsWith('/admin/fotografos')
        ? '/panel/plataforma'
        : '/panel/plataforma/eventos';
    destino.search = '';
    return NextResponse.redirect(destino);
  }

  const url = req.nextUrl.clone();
  url.pathname = '/admin/login';
  url.search = '';
  return NextResponse.redirect(url);
}

/**
 * /panel, /ingresar, /registro y /nueva-clave: renueva la sesión de Supabase Auth.
 * Es un chequeo rápido; cada página y acción vuelve a verificar en el servidor.
 */
async function fotografos(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return res;

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(list) {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = req.nextUrl;
  const ir = (destino: string) => {
    const url = req.nextUrl.clone();
    url.pathname = destino;
    url.search = '';
    return NextResponse.redirect(url);
  };
  if (!user && (pathname.startsWith('/panel') || pathname === '/nueva-clave')) return ir('/ingresar');
  if (user && (pathname === '/ingresar' || pathname === '/registro')) return ir('/panel');
  return res;
}

export const config = { matcher: ['/admin/:path*', '/panel/:path*', '/ingresar', '/registro', '/nueva-clave'] };
