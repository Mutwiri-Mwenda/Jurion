import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  const { token } = await request.json()
  
  const response = NextResponse.json({ ok: true })
  response.cookies.set('jurion_token', token, {
    path: '/',
    maxAge: 60 * 60 * 24,
    sameSite: 'lax',
    httpOnly: false,
  })
  return response
}
