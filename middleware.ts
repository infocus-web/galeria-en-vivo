import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { dominioDeSlug, esDominioEditor, slugDeHost } from '@/lib/dominios';

/** Rutas de la plataforma que necesitan revisar la sesión (lo demás pasa directo). */
const CON_SESION = /^\/(admin|panel)(\/|$)|^\/(ingresar|registro|nueva-clave)$/;

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Dominio propio de un portfolio (ej. pabloalderete.com): la portada es el portfolio del estudio.
  const host = req.headers.get('host');
  const slug = slugDeHost(host);
  if (slug && esDominioEditor(host)) return dominioEditor(req, slug);
  if (slug) return dominioPortfolio(req, slug);

  if (!CON_SESION.test(pathname)) return NextResponse.next();
  if (pathname.startsWith('/admin')) return admin(req);
  return fotografos(req);
}

/** En un dominio de portfolio solo se ven el portfolio y los contratos; el resto va a la plataforma. */
function dominioPortfolio(req: NextRequest, slug: string) {
  const { pathname } = req.nextUrl;
  if (pathname === '/') {
    const url = req.nextUrl.clone();
    url.pathname = `/f/${slug}`;
    return NextResponse.rewrite(url);
  }
  // Álbum de un trabajo (pabloalderete.com/t/<trabajo>) y página del editor (pabloalderete.com/editor)
  if (/^\/t\/[a-z0-9-]+$/.test(pathname) || /^\/editor(\/listo|\/estilos)?$/.test(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = `/f/${slug}${pathname}`;
    return NextResponse.rewrite(url);
  }
  // Las direcciones largas de la plataforma pasan a las cortas del dominio
  if (pathname === `/f/${slug}` || pathname.startsWith(`/f/${slug}/t/`) || pathname.startsWith(`/f/${slug}/editor`)) {
    const url = req.nextUrl.clone();
    url.pathname = pathname.slice(`/f/${slug}`.length) || '/';
    return NextResponse.redirect(url, 308);
  }
  if (pathname.startsWith('/contrato/')) return NextResponse.next();
  const destino = new URL(`${pathname}${req.nextUrl.search}`, process.env.NEXT_PUBLIC_SITE_URL || 'https://fotosenvivo.com');
  return NextResponse.redirect(destino, 307);
}

/**
 * Dominio propio del editor (ej. afterraw.app): la portada es la página del editor; /editor/listo,
 * /editor/estilos y /comunidad se ven ahí mismo. Lo demás va al portfolio del estudio (o a la plataforma).
 */
function dominioEditor(req: NextRequest, slug: string) {
  const { pathname } = req.nextUrl;
  const reescribir = (destino: string) => {
    const url = req.nextUrl.clone();
    url.pathname = destino;
    return NextResponse.rewrite(url);
  };
  if (pathname === '/') return reescribir(`/f/${slug}/editor`);
  if (/^\/editor\/(listo|estilos|clave|sugerencias)$/.test(pathname)) return reescribir(`/f/${slug}${pathname}`);
  if (/^\/(listo|estilos|confirmar|clave|sugerencias)$/.test(pathname)) return reescribir(`/f/${slug}/editor${pathname}`);
  if (pathname === '/editor' || pathname === `/f/${slug}/editor`) {
    const url = req.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url, 308);
  }
  if (pathname === '/admin') return conSesion(req, `/f/${slug}/editor/admin`);
  // Comunidad: lista, ingreso, publicar, cada publicación y la descarga del perfil (con la sesión al día)
  if (/^\/comunidad(\/(entrar|publicar|[0-9a-f-]{36}(\/perfil)?))?$/.test(pathname)) return conSesion(req, `/f/${slug}/editor${pathname}`);
  if (pathname.startsWith('/contrato/')) return NextResponse.next();
  const portfolio = dominioDeSlug(slug);
  const destino = portfolio
    ? new URL(`${pathname}${req.nextUrl.search}`, `https://${portfolio}`)
    : new URL(`${pathname}${req.nextUrl.search}`, process.env.NEXT_PUBLIC_SITE_URL || 'https://fotosenvivo.com');
  return NextResponse.redirect(destino, 307);
}

/** Reescribe a `destino` renovando antes la sesión de Supabase Auth (para páginas con ingreso fuera de /panel). */
async function conSesion(req: NextRequest, destino: string) {
  const url = req.nextUrl.clone();
  url.pathname = destino;
  let res = NextResponse.rewrite(url, { request: req });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return res;
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(list) {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.rewrite(url, { request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  return res;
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

// Todo menos archivos internos y estáticos: hace falta para reconocer los dominios de portfolio.
// Las rutas que no necesitan sesión salen enseguida (ver CON_SESION).
export const config = { matcher: ['/((?!_next/|api/|favicon|robots|sitemap|.*\\.(?:png|jpg|jpeg|webp|svg|ico|css|js|txt|xml|pdf|html|json|mp4|webm)$).*)'] };
