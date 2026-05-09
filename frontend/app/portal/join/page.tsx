'use client'
import { useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'

const API = 'http://localhost:8080'

interface InviteInfo {
  client_name: string
  email: string
  firm_name: string
}

export default function PortalJoinPage() {
  const searchParams = useSearchParams()
  const router       = useRouter()
  const token        = searchParams.get('token') ?? ''

  const [info, setInfo]           = useState<InviteInfo | null>(null)
  const [infoError, setInfoError] = useState('')
  const [password, setPassword]   = useState('')
  const [confirm, setConfirm]     = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError]         = useState('')

  useEffect(() => {
    if (!token) { setInfoError('No invite token found in the link.'); return }
    fetch(`${API}/portal/invite-info?token=${token}`)
      .then(r => r.json())
      .then(d => {
        if (d.error) setInfoError(d.error)
        else setInfo(d)
      })
      .catch(() => setInfoError('Failed to validate invite link.'))
  }, [token])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) { setError('Password must be at least 8 characters'); return }
    if (password !== confirm) { setError('Passwords do not match'); return }
    setSubmitting(true); setError('')
    try {
      const res = await fetch(`${API}/portal/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Failed to activate portal'); return }
      localStorage.setItem('portal_token', data.token)
      localStorage.setItem('portal_client_id', data.client_id)
      router.push('/portal/dashboard')
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0d] flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="font-serif text-2xl font-light tracking-tight text-center mb-8">
          <span className="text-[#c9a84c]">J</span>urion
        </div>

        {infoError ? (
          <div className="bg-[#111115] border border-white/10 rounded-2xl p-8 text-center">
            <div className="text-white/30 text-4xl mb-4">⚠</div>
            <h2 className="text-lg text-white/70 font-light mb-2">Invalid invite</h2>
            <p className="text-sm text-white/30">{infoError}</p>
            <a href="/portal/login" className="block mt-6 text-sm text-[#c9a84c] hover:underline">
              Sign in instead
            </a>
          </div>
        ) : !info ? (
          <div className="text-center text-white/30 text-sm">Validating invite…</div>
        ) : (
          <div className="bg-[#111115] border border-white/10 rounded-2xl p-8">
            <div className="mb-6 text-center">
              <h1 className="text-xl font-serif font-light text-white/90 mb-1">
                Welcome, {info.client_name.split(' ')[0]}
              </h1>
              <p className="text-sm text-white/30">
                {info.firm_name} has invited you to their client portal
              </p>
              <p className="text-xs text-white/20 mt-1">{info.email}</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-white/40 mb-1">Create a password</label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  minLength={8}
                  placeholder="At least 8 characters"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder-white/20 focus:outline-none focus:border-[#c9a84c]/40"
                />
              </div>
              <div>
                <label className="block text-xs text-white/40 mb-1">Confirm password</label>
                <input
                  type="password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  required
                  placeholder="Re-enter password"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder-white/20 focus:outline-none focus:border-[#c9a84c]/40"
                />
              </div>

              {error && <p className="text-xs text-red-400">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] text-sm rounded-lg hover:bg-[#c9a84c]/25 transition-all disabled:opacity-50 mt-2"
              >
                {submitting ? 'Setting up…' : 'Access my portal'}
              </button>
            </form>

            <p className="text-center text-xs text-white/20 mt-6">
              Already set up?{' '}
              <a href="/portal/login" className="text-[#c9a84c] hover:underline">Sign in</a>
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
