'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import api from '@/lib/api'

interface User {
  id: string
  email: string
  full_name: string
  role: string
  plan: string
}

interface AuthContextType {
  user: User | null
  token: string | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  loading: boolean
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType)

const setTokenCookie = (token: string) => {
  document.cookie = `jurion_token=${token}; path=/; max-age=${60 * 60 * 24}; SameSite=Lax`
}

const clearTokenCookie = () => {
  document.cookie = 'jurion_token=; path=/; max-age=0'
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser]       = useState<User | null>(null)
  const [token, setToken]     = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    const t = localStorage.getItem('jurion_token')
    const u = localStorage.getItem('jurion_user')
    if (t && u) {
      setToken(t)
      setUser(JSON.parse(u))
      setTokenCookie(t)
      // Silently refresh plan from DB — handles post-payment upgrades without re-login
      api.get('/auth/me').then(res => {
        const fresh: User = {
          id:        res.data.id,
          email:     res.data.email,
          full_name: res.data.full_name,
          role:      res.data.role,
          plan:      res.data.plan,
        }
        localStorage.setItem('jurion_user', JSON.stringify(fresh))
        setUser(fresh)
      }).catch(() => {})
    }
    setLoading(false)
  }, [])

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password })
    const { token, user } = res.data
    localStorage.setItem('jurion_token', token)
    localStorage.setItem('jurion_user', JSON.stringify(user))
    setTokenCookie(token)
    setToken(token)
    setUser(user)
    router.push('/dashboard')
  }

  const logout = async () => {
    try { await api.post('/auth/logout') } catch {}
    localStorage.removeItem('jurion_token')
    localStorage.removeItem('jurion_user')
    clearTokenCookie()
    setToken(null)
    setUser(null)
    router.push('/login')
  }

  const refreshUser = async () => {
    try {
      const res = await api.get('/auth/me')
      const fresh: User = {
        id:        res.data.id,
        email:     res.data.email,
        full_name: res.data.full_name,
        role:      res.data.role,
        plan:      res.data.plan,
      }
      localStorage.setItem('jurion_user', JSON.stringify(fresh))
      setUser(fresh)
    } catch {}
  }

  return (
    <AuthContext.Provider value={{ user, token, login, logout, loading, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)