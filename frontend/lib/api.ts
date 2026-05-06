import axios from 'axios'

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080',
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('jurion_token')
    if (token) config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      if (typeof window !== 'undefined') {
        const token = localStorage.getItem('jurion_token')
        // Only clear and redirect if we actually had a token (real expiry)
        if (token) {
          localStorage.removeItem('jurion_token')
          localStorage.removeItem('jurion_user')
          document.cookie = 'jurion_token=; path=/; max-age=0'
          window.location.href = '/login'
        }
      }
    }
    return Promise.reject(err)
  }
)

export default api
