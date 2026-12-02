export const dynamic = 'force-dynamic';
import { NextResponse, type NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const isAuthenticated = request.cookies.get('__session')?.value === 'true';
  const { pathname } = request.nextUrl;

  // Add `pathname === '/'` and `/portal/wifi` so the landing page and guest Wi-Fi captive portal are public
  const isPublicPath = ['/login', '/signup', '/forgot-password', '/book', '/display', '/staff', '/portal/wifi'].some(path => pathname.startsWith(path)) || pathname === '/';

  // Note: Redirection for authenticated users on login/signup is now handled by the LoginPage client-side 
  // to correctly distinguish between Admins and Members.

  // Redirect unauthenticated users to login if trying to access protected routes,
  // preserving the intended destination in ?redirect=
  if (!isAuthenticated && !isPublicPath) {
    const loginUrl = new URL('/login', request.url);
    if (pathname && pathname !== '/' && !pathname.startsWith('/login')) {
      loginUrl.searchParams.set('redirect', pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|book|.*\\..*).*)',
  ],
};