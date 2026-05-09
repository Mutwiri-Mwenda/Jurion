'use client'
import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import api from '@/lib/api'
import { useAuth } from '@/lib/auth'

interface InviteInfo {
  email: string
  firm_name: string
  firm_role: string
  invited_by: string
}

const ROLE_LABELS: Record<string, string> = {
  senior_associate: 'Senior Associate',
  associate:        'Associate',
}

export default function JoinPage() {
  const searchParams = useSearchParams()
  const router       = useRouter()
  const { login }    = useAuth()

  const token = searchParams.get('token') ?? ''

  const [info, setInfo]           = useState<InviteInfo | null>(null)
  const [infoError, setInfoError] = useState('')
  const [fullName, setFullName]   = useState('')
  const [password, setPassword]   = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    if (!token) {
      setInfoError('No invite token found in URL.')
      return
    }
    api.get(`/auth/invite-info?token=${token}`)
      .then(res => setInfo(res.data))
      .catch(err => {
        setInfoError(err.response?.data?.error || 'Invalid or expired invite link.')
      })
  }, [token])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) {
      setFormError('Password must be at least 8 characters')
      return
    }
    setSubmitting(true)
    setFormError('')
    try {
      const res = await api.post('/auth/join', { token, full_name: fullName, password })
      // Store token + user the same way login does
      const { token: jwt, user } = res.data
      localStorage.setItem('jurion_token', jwt)
      localStorage.setItem('jurion_user', JSON.stringify(user))
      document.cookie = `jurion_token=${jwt}; path=/; max-age=${60 * 60 * 24}; SameSite=Lax`
      router.push('/dashboard')
    } catch (err: unknown) {
      const e = err as { response?: { data?: { error?: string } } }
      setFormError(e.response?.data?.error || 'Failed to complete registration')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0d] flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <Link href="/" className="font-serif text-2xl font-light tracking-tight block text-center mb-8">
          <span className="text-[#c9a84c]">J</span>urion
        </Link>

        {infoError ? (
          <div className="bg-[#111115] border border-white/10 rounded-2xl p-8 text-center">
            <div className="text-white/30 text-4xl mb-4">⚠</div>
            <h2 className="text-lg text-white/70 font-light mb-2">Invalid invite</h2>
            <p className="text-sm text-white/30">{infoError}</p>
            <Link href="/login" className="block mt-6 text-sm text-[#c9a84c] hover:underline">
              Sign in instead
            </Link>
          </div>
        ) : !info ? (
          <div className="text-center text-white/30 text-sm">Validating invite…</div>
        ) : (
          <div className="bg-[#111115] border border-white/10 rounded-2xl p-8">
            <div className="mb-6 text-center">
              <h1 className="text-xl font-serif font-light text-white/90 mb-1">Join {info.firm_name}</h1>
              <p className="text-sm text-white/30">
                {info.invited_by ? `Invited by ${info.invited_by}` : 'You have been invited'} as{' '}
                <span className="text-white/50">{ROLE_LABELS[info.firm_role] ?? info.firm_role}</span>
              </p>
              <p className="text-xs text-white/20 mt-1">{info.email}</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-white/40 mb-1">Full name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  required
                  minLength={2}
                  placeholder="Your full name"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder-white/20 focus:outline-none focus:border-[#c9a84c]/40"
                />
              </div>

              <div>
                <label className="block text-xs text-white/40 mb-1">Password</label>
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

              {formError && (
                <p className="text-xs text-red-400">{formError}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] text-sm rounded-lg hover:bg-[#c9a84c]/25 transition-all disabled:opacity-50 mt-2"
              >
                {submitting ? 'Setting up account…' : 'Complete registration'}
              </button>
            </form>

            <p className="text-center text-xs text-white/20 mt-6">
              Already have an account?{' '}
              <Link href="/login" className="text-[#c9a84c] hover:underline">Sign in</Link>
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
