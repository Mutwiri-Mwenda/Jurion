import api from '../api'
import type { Matter, MatterParty } from '../types'

export const mattersService = {
  list: (status?: string, clientId?: string) =>
    api.get('/matters', {
      params: {
        ...(status   ? { status }            : {}),
        ...(clientId ? { client_id: clientId } : {}),
      }
    }).then(r => r.data.matters as Matter[]),
  get: (id: string) =>
    api.get(`/matters/${id}`).then(r => r.data as Matter),
  create: (data: Partial<Matter>) =>
    api.post('/matters', data).then(r => r.data),
  update: (id: string, data: Partial<Matter>) =>
    api.put(`/matters/${id}`, data).then(r => r.data),
  close: (id: string) =>
    api.patch(`/matters/${id}/close`),
  listParties: (matterId: string) =>
    api.get(`/matters/${matterId}/parties`).then(r => r.data.parties as MatterParty[]),
  addParty: (matterId: string, data: Partial<MatterParty>) =>
    api.post(`/matters/${matterId}/parties`, data).then(r => r.data as MatterParty),
  removeParty: (matterId: string, partyId: string) =>
    api.delete(`/matters/${matterId}/parties/${partyId}`),
}