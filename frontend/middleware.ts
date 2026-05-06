import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

// Public routes — no auth needed
const PUBLIC = ['/login', '/register', '/', '/portal', '/auth/callback']

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const token = request.cookies.get('jurion_token')?.value

  const isPublic = PUBLIC.some(p => pathname === p || pathname.startsWith('/_next') || pathname.startsWith('/favicon')) || pathname.startsWith('/portal') || pathname.startsWith('/auth/callback')

  // Not logged in + trying to access protected route → redirect to login
  if (!isPublic && !token) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  // Already logged in + trying to access login/register → redirect to dashboard
  if (token && (pathname === '/login' || pathname === '/register')) {
    return NextResponse.redirect(new URL('/dashboard', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}