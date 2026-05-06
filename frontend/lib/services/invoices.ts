import api from '../api'
import type { Invoice } from '../types'

export const invoicesService = {
  list: (status?: string) =>
    api.get('/invoices', { params: status ? { status } : {} }).then(r => r.data.invoices as Invoice[]),
  get: (id: string) =>
    api.get(`/invoices/${id}`).then(r => r.data),
  create: (data: any) =>
    api.post('/invoices', data).then(r => r.data),
  markPaid: (id: string, amount: number, reference?: string) =>
    api.post(`/invoices/${id}/pay`, { amount, reference }),
  updateStatus: (id: string, status: string) =>
    api.patch(`/invoices/${id}/status`, { status }),
  delete: (id: string) =>
    api.delete(`/invoices/${id}`),
}
