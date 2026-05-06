import type { DashboardStats, Matter, CalendarEvent } from '../types'
import { mattersService } from './matters'
import { clientsService } from './clients'
import { invoicesService } from './invoices'
import { calendarService } from './calendar'

export const dashboardService = {
  getStats: async (): Promise<DashboardStats> => {
    const [matters, clients, invoices, events] = await Promise.all([
      mattersService.list(),
      clientsService.list(),
      invoicesService.list(),
      calendarService.list(),
    ])
    return {
      active_matters:     matters.filter(m => m.status === 'active').length,
      total_clients:      clients.length,
      unpaid_invoices:    `KES ${invoices.filter(i => i.status !== 'paid').length > 0 ? invoices.filter(i => i.status !== 'paid').reduce((sum, i) => sum + parseFloat(i.total_amount || '0'), 0).toLocaleString() : '0'}`,
      upcoming_deadlines: events.filter(e => new Date(e.event_date) >= new Date()).length,
    }
  },

  getRecentMatters: async (limit = 3): Promise<Matter[]> =>
    mattersService.list().then(m => m.slice(0, limit)),

  getUpcomingEvents: async (limit = 5): Promise<CalendarEvent[]> =>
    calendarService.list().then(events =>
      events
        .filter(e => new Date(e.event_date) >= new Date())
        .sort((a, b) => a.event_date.localeCompare(b.event_date))
        .slice(0, limit)
    ),
}