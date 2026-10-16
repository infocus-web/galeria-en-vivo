import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith('/admin/login')) return NextResponse.next();

  const cookie = req.cookies.get(ADMIN_COOKIE)?.value;
  if (process.env.ADMIN_PASSWORD && cookie === (await adminToken())) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = '/admin/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/admin/:path*', '/api/qr/:path*', '/api/admin/:path*'] };
