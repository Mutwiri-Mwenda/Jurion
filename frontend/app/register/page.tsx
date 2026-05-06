'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import api from '@/lib/api'

export default function RegisterPage() {
  const router = useRouter()
  const [form, setForm] = useState({
    full_name: '', email: '', password: '', role: 'advocate', lsk_number: '',
  })
  const [error, setError]     = useState('')
  const [loading, setLoading] = useState(false)

  const set = (key: string, val: string) => setForm(f => ({ ...f, [key]: val }))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await api.post('/auth/register', form)
      router.push('/login?registered=1')
    } catch (err: any) {
      setError(err.response?.data?.error || 'Registration failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const inp = "w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-3 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/50 transition-colors"

  return (
    <div className="min-h-screen bg-[#08080a] flex items-center justify-center px-4 py-12"
      style={{ background: 'radial-gradient(ellipse at 50% 0%, #1a1408 0%, #08080a 60%)' }}>

      <div className="w-full max-w-sm">

        <Link href="/" className="block text-center font-serif text-2xl font-light tracking-tight mb-10">
          <span className="text-[#c9a84c]">J</span>urion
        </Link>

        <div className="bg-[#0f0f14] border border-white/8 rounded-2xl p-8">
          <h1 className="font-serif font-light text-3xl text-[#e8e8ec] mb-1">Create account</h1>
          <p className="text-sm text-white/30 mb-8">Free trial · no credit card needed</p>

          {error && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl mb-6">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] uppercase tracking-widest text-white/30">Full name</label>
              <input type="text" value={form.full_name} onChange={e => set('full_name', e.target.value)}
                placeholder="Your full name" required autoFocus className={inp} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] uppercase tracking-widest text-white/30">Email</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)}
                placeholder="your@email.com" required className={inp} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] uppercase tracking-widest text-white/30">Password</label>
              <input type="password" value={form.password} onChange={e => set('password', e.target.value)}
                placeholder="Minimum 8 characters" required minLength={8} className={inp} />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] uppercase tracking-widest text-white/30">I am a</label>
              <select value={form.role} onChange={e => set('role', e.target.value)} className={inp}>
                <option value="advocate">Advocate</option>
                <option value="student">Law student</option>
              </select>
            </div>

            {form.role === 'advocate' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase tracking-widest text-white/30">
                  LSK number <span className="normal-case text-white/20 font-normal">(optional)</span>
                </label>
                <input type="text" value={form.lsk_number} onChange={e => set('lsk_number', e.target.value)}
                  placeholder="e.g. 12345" className={inp} />
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !form.full_name || !form.email || !form.password}
              className="mt-2 bg-[#e8e8ec] text-[#08080a] font-semibold py-3 rounded-xl text-sm hover:opacity-85 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? 'Creating account...' : 'Create free account'}
            </button>

            <div className="flex items-center gap-3 my-1">
              <div className="flex-1 h-px bg-white/8" />
              <span className="text-[10px] text-white/20 uppercase tracking-widest">or</span>
              <div className="flex-1 h-px bg-white/8" />
            </div>

            <button type="button"
              onClick={() => window.location.href = 'http://localhost:8080/auth/google'}
              className="flex items-center justify-center gap-3 w-full border border-white/10 text-white/55 py-3 rounded-xl text-sm hover:border-white/20 hover:text-white/80 transition-all">
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Sign up with Google
            </button>
          </form>
        </div>

        <p className="text-center text-sm text-white/25 mt-6">
          Already have an account?{' '}
          <Link href="/login" className="text-[#c9a84c] hover:text-[#e8c878] transition-colors">
            Sign in
          </Link>
        </p>

      </div>
    </div>
  )
}