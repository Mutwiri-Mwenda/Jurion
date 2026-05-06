'use client'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

function CallbackHandler() {
  const params = useSearchParams()
  const [status, setStatus] = useState('Signing you in...')

  useEffect(() => {
    const token = params.get('token')
    const name  = params.get('name')
    const email = params.get('email')
    const role  = params.get('role')
    const plan  = params.get('plan')
    const id    = params.get('id')

    if (!token) {
      setStatus('No token received — redirecting to login...')
      const t = setTimeout(() => { window.location.href = '/login' }, 800)
      return () => clearTimeout(t)
    }

    const user = { id, email, full_name: name, role, plan }
    localStorage.setItem('jurion_token', token)
    localStorage.setItem('jurion_user', JSON.stringify(user))

    // Set cookie via Next.js API route so middleware can see it
    fetch('/api/auth/set-cookie', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    }).then(() => {
      setStatus('Done! Loading dashboard...')
      window.location.href = '/dashboard'
    }).catch(() => {
      // Fallback — set directly and hope for the best
      document.cookie = `jurion_token=${token}; path=/; max-age=${60*60*24}; SameSite=Lax`
      window.location.href = '/dashboard'
    })
  }, [params])

  return (
    <div className="min-h-screen bg-[#08080a] flex items-center justify-center">
      <div className="text-center space-y-3">
        <div className="w-8 h-8 border-2 border-[#c9a84c] border-t-transparent rounded-full animate-spin mx-auto" />
        <div className="text-white/40 text-sm">{status}</div>
      </div>
    </div>
  )
}

export default function AuthCallback() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#08080a] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#c9a84c] border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <CallbackHandler />
    </Suspense>
  )
}
