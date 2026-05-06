import api from '../api'
import type { User } from '../types'

export const authService = {
  register: (data: {
    full_name: string
    email: string
    password: string
    role: string
    lsk_number?: string
  }) => api.post('/auth/register', data).then(r => r.data),

  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }).then(r => r.data as { token: string; user: User }),

  logout: () => api.post('/auth/logout'),

  me: () => api.get('/auth/me').then(r => r.data as User),
}