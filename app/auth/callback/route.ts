import { NextResponse, type NextRequest } from 'next/server';
import { supabaseSesion } from '@/lib/supabase/server';

// Destino del link de confirmación del mail: cambia el código por una sesión y abre el panel.
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  if (code) {
    const { error } = await (await supabaseSesion()).auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/panel', req.url));
  }
  return NextResponse.redirect(new URL('/ingresar?error=link', req.url));
}
