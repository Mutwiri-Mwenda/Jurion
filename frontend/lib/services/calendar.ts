import api from '../api'
import type { CalendarEvent } from '../types'

export const calendarService = {
  list: (from?: string, to?: string) =>
    api.get('/events', { params: { from, to } })
      .then(r => r.data.events as CalendarEvent[]),

  create: (data: Partial<CalendarEvent>) =>
    api.post('/events', data).then(r => r.data),

  update: (id: string, data: Partial<CalendarEvent>) =>
    api.put(`/events/${id}`, data).then(r => r.data),

  delete: (id: string) =>
    api.delete(`/events/${id}`).then(r => r.data),
}