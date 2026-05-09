'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import api from '@/lib/api'

export type FirmRole = 'owner' | 'senior_associate' | 'associate'

export type Permission =
  | 'view_financials'
  | 'view_all_invoices'
  | 'view_all_matters'
  | 'manage_team'
  | 'manage_billing'
  | 'setup_client_portal'

const PERMISSIONS: Record<Permission, FirmRole[]> = {
  view_financials:    ['owner', 'senior_associate'],
  view_all_invoices:  ['owner', 'senior_associate'],
  view_all_matters:   ['owner', 'senior_associate'],
  manage_team:        ['owner'],
  manage_billing:     ['owner'],
  setup_client_portal:['owner', 'senior_associate'],
}

export interface User {
  id: string
  email: string
  full_name: string
  role: string
  plan: string
  firm_plan?: string
  firm_id?: string
  firm_role?: FirmRole
}

interface AuthContextType {
  user: User | null
  token: string | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  loading: boolean
  refreshUser: () => Promise<void>
  can: (permission: Permission) => boolean
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType)

const setTokenCookie = (token: string) => {
  document.cookie = `jurion_token=${token}; path=/; max-age=${60 * 60 * 24}; SameSite=Lax`
}

const clearTokenCookie = () => {
  document.cookie = 'jurion_token=; path=/; max-age=0'
}

function checkPermission(user: User | null, permission: Permission): boolean {
  // Guard against stale localStorage where firm_role might be a NullString object
  const raw: unknown = user?.firm_role
  const role: FirmRole = (typeof raw === 'string' && raw ? raw as FirmRole : undefined) ?? 'owner'
  return PERMISSIONS[permission].includes(role)
}

function buildUser(data: Record<string, string>): User {
  return {
    id:        data.id,
    email:     data.email,
    full_name: data.full_name,
    role:      data.role,
    plan:      data.plan,
    firm_plan: data.firm_plan || undefined,
    firm_id:   data.firm_id   || undefined,
    firm_role: (data.firm_role as FirmRole) || undefined,
  }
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
      // Silently refresh from DB — handles post-payment upgrades and role changes
      api.get('/auth/me').then(res => {
        const fresh = buildUser(res.data)
        localStorage.setItem('jurion_user', JSON.stringify(fresh))
        setUser(fresh)
      }).catch(() => {})
    }
    setLoading(false)
  }, [])

  const login = async (email: string, password: string) => {
    const res = await api.post('/auth/login', { email, password })
    const { token, user } = res.data
    const built = buildUser(user)
    localStorage.setItem('jurion_token', token)
    localStorage.setItem('jurion_user', JSON.stringify(built))
    setTokenCookie(token)
    setToken(token)
    setUser(built)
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
      const fresh = buildUser(res.data)
      localStorage.setItem('jurion_user', JSON.stringify(fresh))
      setUser(fresh)
    } catch {}
  }

  const can = (permission: Permission) => checkPermission(user, permission)

  return (
    <AuthContext.Provider value={{ user, token, login, logout, loading, refreshUser, can }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
