'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function PortalLogin() {
  const router = useRouter()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState('')
  const [loading, setLoading]   = useState(false)

  const login = async () => {
    setLoading(true); setError('')
    try {
      const res = await fetch('http://localhost:8080/portal/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      })
      const data = await res.json()
      console.log('Portal login response:', res.status, data)
      if (!res.ok) { setError(data.error || 'Login failed'); return }
      localStorage.setItem('portal_token', data.token)
      localStorage.setItem('portal_client_id', data.client_id)
      router.push('/portal/dashboard')
    } catch (e) { console.error(e); setError('Connection error') }
    finally { setLoading(false) }
  }

  const inp = "w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-3 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"

  return (
    <div className="min-h-screen bg-[#08080a] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-10">
          <div className="font-serif text-3xl text-[#e8e8ec] mb-1">Jurion</div>
          <div className="text-white/25 text-sm">Client Portal</div>
        </div>
        <div className="bg-[#0f0f14] border border-white/5 rounded-2xl p-8">
          <h1 className="font-serif font-light text-xl text-[#e8e8ec] mb-6">Sign in</h1>
          <div className="flex flex-col gap-4">
            <div>
              <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Email</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                placeholder="your@email.com" className={inp} autoFocus
                onKeyDown={e => e.key === 'Enter' && login()} />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                placeholder="••••••••" className={inp}
                onKeyDown={e => e.key === 'Enter' && login()} />
            </div>
            {error && <div className="text-red-400 text-xs text-center">{error}</div>}
            <button onClick={login} disabled={loading || !email || !password}
              className="w-full bg-[#c9a84c] text-[#08080a] font-semibold py-3 rounded-xl text-sm hover:opacity-85 disabled:opacity-40 transition-opacity mt-2">
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </div>
        <p className="text-center text-white/15 text-xs mt-6">
          Access provided by your advocate · Powered by Jurion
        </p>
      </div>
    </div>
  )
}
