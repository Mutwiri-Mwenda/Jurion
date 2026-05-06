import api from '../api'
import type { Client } from '../types'

export const clientsService = {
  list: () =>
    api.get('/clients').then(r => r.data.clients as Client[]),
  get: (id: string) =>
    api.get(`/clients/${id}`).then(r => r.data as Client),
  lookup: (idNumber: string) =>
    api.get(`/clients/lookup?id_number=${idNumber}`).then(r => r.data),
  create: (data: Partial<Client>) =>
    api.post('/clients', data).then(r => r.data),
  update: (id: string, data: Partial<Client>) =>
    api.put(`/clients/${id}`, data).then(r => r.data),
}
