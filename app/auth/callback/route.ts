import { NextResponse, type NextRequest } from 'next/server';
import { supabaseSesion } from '@/lib/supabase/server';

// Destino de los links del mail (confirmar cuenta o recuperar contraseña):
// cambia el código por una sesión y sigue a `next` (solo rutas propias) o al panel.
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const next = req.nextUrl.searchParams.get('next') || '';
  const destino = /^\/[a-z0-9/-]*$/i.test(next) && !next.startsWith('//') ? next : '/panel';
  if (code) {
    const { error } = await (await supabaseSesion()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(destino, req.url));
  }
  return NextResponse.redirect(new URL('/ingresar?error=link', req.url));
}
