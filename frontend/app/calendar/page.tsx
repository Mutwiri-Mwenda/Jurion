'use client'
import { useState, useEffect } from 'react'
import Sidebar from '@/components/Sidebar'
import UpgradeModal from '@/components/UpgradeModal'
import { useAuth } from '@/lib/auth'
import api from '@/lib/api'

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']
const DAYS   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']

interface CalEvent {
  id: string; title: string; court: string; event_date: string
  event_type: string; matter_id: string | null; description: string
}
interface Matter { id: string; title: string }

const TYPE_COLOR: Record<string, string> = {
  hearing:  'bg-blue-400/15 border-blue-400/30 text-blue-400',
  mention:  'bg-[#c9a84c]/15 border-[#c9a84c]/30 text-[#c9a84c]',
  deadline: 'bg-red-400/15 border-red-400/30 text-red-400',
  meeting:  'bg-emerald-400/15 border-emerald-400/30 text-emerald-400',
  other:    'bg-white/10 border-white/20 text-white/50',
}
const TYPE_BADGE: Record<string, string> = {
  hearing:  'bg-blue-400/10 text-blue-400 border border-blue-400/20',
  mention:  'bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/20',
  deadline: 'bg-red-400/10 text-red-400 border border-red-400/20',
  meeting:  'bg-emerald-400/10 text-emerald-400 border border-emerald-400/20',
  other:    'bg-white/5 text-white/40 border border-white/10',
}

const inp = "bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors w-full"

export default function CalendarPage() {
  const { user } = useAuth()
  const today = new Date()

  if (user && user.plan !== 'pro') {
    return (
      <div className="flex h-screen overflow-hidden bg-[#08080a]">
        <Sidebar active="Calendar" />
        <main className="flex-1 flex items-center justify-center">
          <UpgradeModal onClose={() => {}} message="Court calendar & deadline tracking is a Pro feature." />
        </main>
      </div>
    )
  }
  const [year, setYear]     = useState(today.getFullYear())
  const [month, setMonth]   = useState(today.getMonth())
  const [events, setEvents] = useState<CalEvent[]>([])
  const [matters, setMatters] = useState<Matter[]>([])
  const [showNew, setShowNew] = useState(false)
  const [saving, setSaving]   = useState(false)
  const [newEvent, setNewEvent] = useState({
    title: '', court: '', date: '', time: '09:00',
    event_type: 'hearing', matter_id: '', description: ''
  })

  const loadEvents = async () => {
    const start = `${year}-${String(month+1).padStart(2,'0')}-01`
    const end   = `${year}-${String(month+1).padStart(2,'0')}-${new Date(year, month+1, 0).getDate()}`
    const res = await api.get(`/events?from=${start}&to=${end}`)
    setEvents(res.data.events || [])
  }

  useEffect(() => {
    api.get('/matters').then(r => setMatters(r.data.matters || []))
  }, [])

  useEffect(() => { loadEvents() }, [year, month])

  const firstDay    = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]

  const eventsForDay = (day: number) => {
    const d = `${year}-${String(month+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`
    return events.filter(e => e.event_date.startsWith(d))
  }

  const upcoming = [...events]
    .filter(e => new Date(e.event_date) >= today)
    .sort((a,b) => a.event_date.localeCompare(b.event_date))
    .slice(0, 5)

  const prevMonth = () => { if (month === 0) { setMonth(11); setYear(y=>y-1) } else setMonth(m=>m-1) }
  const nextMonth = () => { if (month === 11) { setMonth(0); setYear(y=>y+1) } else setMonth(m=>m+1) }

  const saveEvent = async () => {
    if (!newEvent.title || !newEvent.date) return
    setSaving(true)
    try {
      await api.post('/events', {
        title:      newEvent.title,
        court:      newEvent.court || undefined,
        event_date: `${newEvent.date}T${newEvent.time}:00`,
        event_type: newEvent.event_type,
        matter_id:  newEvent.matter_id || undefined,
        description: newEvent.description || undefined,
      })
      setShowNew(false)
      setNewEvent({ title:'', court:'', date:'', time:'09:00', event_type:'hearing', matter_id:'', description:'' })
      await loadEvents()
    } catch { alert('Failed to save event') }
    finally { setSaving(false) }
  }

  const deleteEvent = async (id: string) => {
    await api.delete(`/events/${id}`)
    setEvents(ev => ev.filter(e => e.id !== id))
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Calendar" />
      <main className="flex-1 overflow-y-auto">

        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 border-b border-white/5">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Practice</div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Calendar</h1>
          </div>
          <button onClick={() => setShowNew(true)}
            className="bg-[#e8e8ec] text-[#08080a] font-semibold px-4 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
            + Add event
          </button>
        </div>

        <div className="px-8 py-6 flex gap-6 max-w-6xl">
          {/* Calendar grid */}
          <div className="flex-1">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-serif font-light text-xl text-[#e8e8ec]">
                {MONTHS[month]} <span className="text-white/30">{year}</span>
              </h2>
              <div className="flex gap-1">
                <button onClick={prevMonth} className="w-8 h-8 flex items-center justify-center rounded-lg text-white/35 hover:text-white/70 hover:bg-white/5 transition-all">‹</button>
                <button onClick={() => { setMonth(today.getMonth()); setYear(today.getFullYear()) }}
                  className="px-3 h-8 text-xs text-[#c9a84c] border border-[#c9a84c]/20 rounded-lg hover:bg-[#c9a84c]/8 transition-all">Today</button>
                <button onClick={nextMonth} className="w-8 h-8 flex items-center justify-center rounded-lg text-white/35 hover:text-white/70 hover:bg-white/5 transition-all">›</button>
              </div>
            </div>

            <div className="grid grid-cols-7 mb-2">
              {DAYS.map(d => <div key={d} className="text-center text-[10px] uppercase tracking-widest text-white/20 py-2">{d}</div>)}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {cells.map((day, i) => {
                if (!day) return <div key={`e-${i}`} />
                const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear()
                const dayEvents = eventsForDay(day)
                return (
                  <div key={day} className={`min-h-[80px] rounded-xl p-2 border transition-colors cursor-pointer
                    ${isToday ? 'bg-[#c9a84c]/8 border-[#c9a84c]/25' : 'bg-[#0f0f14] border-white/5 hover:border-white/12'}`}>
                    <div className={`text-xs font-medium mb-1.5 ${isToday ? 'text-[#c9a84c]' : 'text-white/40'}`}>{day}</div>
                    <div className="flex flex-col gap-0.5">
                      {dayEvents.slice(0,2).map(e => (
                        <div key={e.id} className={`text-[9px] px-1.5 py-0.5 rounded border truncate ${TYPE_COLOR[e.event_type] || TYPE_COLOR.other}`}>
                          {e.title}
                        </div>
                      ))}
                      {dayEvents.length > 2 && <div className="text-[9px] text-white/25 pl-1">+{dayEvents.length-2} more</div>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Upcoming */}
          <div className="w-72 flex-shrink-0">
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-4">Upcoming</div>
            <div className="flex flex-col gap-3">
              {upcoming.length === 0 ? (
                <div className="text-center py-8 text-white/20 text-sm">No upcoming events</div>
              ) : upcoming.map(e => (
                <div key={e.id} className="bg-[#0f0f14] border border-white/5 rounded-2xl p-4 hover:border-white/12 transition-colors group">
                  <div className="flex items-start justify-between mb-2">
                    <span className={`text-[9px] px-2 py-0.5 rounded-full capitalize ${TYPE_BADGE[e.event_type] || TYPE_BADGE.other}`}>{e.event_type}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-white/25">
                        {new Date(e.event_date).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})}
                      </span>
                      <button onClick={() => deleteEvent(e.id)}
                        className="text-red-400/0 group-hover:text-red-400/40 hover:!text-red-400 text-xs transition-all">×</button>
                    </div>
                  </div>
                  <div className="text-sm text-white/65 leading-snug mb-2">{e.title}</div>
                  <div className="flex items-center gap-2 text-[10px]">
                    {e.court && <span className="text-[#c9a84c] font-mono">{e.court}</span>}
                    <span className="text-white/25">{new Date(e.event_date).toLocaleDateString('en-KE',{day:'numeric',month:'short'})}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6">
              <div className="text-[10px] uppercase tracking-widest text-white/20 mb-3">Legend</div>
              <div className="flex flex-col gap-2">
                {[['Hearing','bg-blue-400'],['Mention','bg-[#c9a84c]'],['Deadline','bg-red-400'],['Meeting','bg-emerald-400']].map(([t,c]) => (
                  <div key={t} className="flex items-center gap-2 text-xs text-white/35">
                    <div className={`w-2 h-2 rounded-full ${c}`} />{t}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* New event modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-md">
            <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-6">Add Event</h2>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Title *</label>
                <input type="text" value={newEvent.title} onChange={e => setNewEvent({...newEvent, title: e.target.value})}
                  placeholder="e.g. Kamau v Equity — Mention" className={inp} autoFocus />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Date *</label>
                  <input type="date" value={newEvent.date} onChange={e => setNewEvent({...newEvent, date: e.target.value})} className={inp} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Time</label>
                  <input type="time" value={newEvent.time} onChange={e => setNewEvent({...newEvent, time: e.target.value})} className={inp} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Type</label>
                  <select value={newEvent.event_type} onChange={e => setNewEvent({...newEvent, event_type: e.target.value})} className={inp}>
                    {['hearing','mention','deadline','meeting','other'].map(t => <option key={t} value={t} className="capitalize">{t}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Court</label>
                  <select value={newEvent.court} onChange={e => setNewEvent({...newEvent, court: e.target.value})} className={inp}>
                    <option value="">— None —</option>
                    {['KESC','KECA','KEHC','KEELRC','KEELC','KEMC'].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Matter</label>
                <select value={newEvent.matter_id} onChange={e => setNewEvent({...newEvent, matter_id: e.target.value})} className={inp}>
                  <option value="">— None —</option>
                  {matters.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Notes</label>
                <textarea value={newEvent.description} onChange={e => setNewEvent({...newEvent, description: e.target.value})}
                  placeholder="Optional notes..." rows={2} className={inp + ' resize-none'} />
              </div>
              <div className="flex gap-3 mt-1">
                <button onClick={() => setShowNew(false)}
                  className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">Cancel</button>
                <button onClick={saveEvent} disabled={saving || !newEvent.title || !newEvent.date}
                  className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 disabled:opacity-40 transition-opacity">
                  {saving ? 'Saving...' : 'Save event'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
