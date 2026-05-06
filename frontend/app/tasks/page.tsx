'use client'
import { useState, useEffect, useCallback } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

const PRIORITY_STYLES: Record<string, string> = {
  urgent: 'bg-red-400/10 text-red-400 border-red-400/20',
  high:   'bg-orange-400/10 text-orange-400 border-orange-400/20',
  normal: 'bg-blue-400/10 text-blue-400 border-blue-400/20',
  low:    'bg-white/5 text-white/25 border-white/10',
}

const STATUS_STYLES: Record<string, string> = {
  pending:     'bg-yellow-400/10 text-yellow-400 border-yellow-400/20',
  in_progress: 'bg-blue-400/10 text-blue-400 border-blue-400/20',
  done:        'bg-emerald-400/10 text-emerald-400 border-emerald-400/20',
  cancelled:   'bg-white/5 text-white/20 border-white/8',
}

interface Task {
  id: string
  matter_id: string | null
  matter_title: string | null
  title: string
  description: string | null
  priority: string
  status: string
  due_date: string | null
  completed_at: string | null
  created_at: string
}

interface Matter { id: string; title: string }

const inp = "bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors w-full"

export default function TasksPage() {
  const [tasks, setTasks]       = useState<Task[]>([])
  const [matters, setMatters]   = useState<Matter[]>([])
  const [loading, setLoading]   = useState(true)
  const [filter, setFilter]     = useState('all')
  const [showNew, setShowNew]   = useState(false)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const [selected, setSelected] = useState<string | null>(null)

  const [form, setForm] = useState({
    title: '', description: '', priority: 'normal',
    due_date: '', matter_id: '',
  })
  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  const loadTasks = useCallback(async () => {
    const params: any = {}
    if (filter !== 'all') params.status = filter
    const res = await api.get('/tasks', { params })
    setTasks(res.data.tasks || [])
  }, [filter])

  useEffect(() => {
    Promise.all([
      api.get('/tasks'),
      api.get('/matters'),
    ]).then(([t, m]) => {
      setTasks(t.data.tasks || [])
      setMatters(m.data.matters || [])
    }).catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { if (!loading) loadTasks() }, [filter])

  const handleCreate = async () => {
    if (!form.title.trim()) return
    setSaving(true); setError('')
    try {
      await api.post('/tasks', {
        title:       form.title,
        description: form.description || undefined,
        priority:    form.priority,
        due_date:    form.due_date || undefined,
        matter_id:   form.matter_id || undefined,
      })
      await loadTasks()
      setShowNew(false)
      setForm({ title: '', description: '', priority: 'normal', due_date: '', matter_id: '' })
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create task')
    } finally { setSaving(false) }
  }

  const handleStatus = async (id: string, status: string) => {
    await api.put(`/tasks/${id}`, { status })
    await loadTasks()
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this task?')) return
    await api.delete(`/tasks/${id}`)
    await loadTasks()
    if (selected === id) setSelected(null)
  }

  const isOverdue = (t: Task) =>
    t.due_date && t.status !== 'done' && t.status !== 'cancelled' &&
    new Date(t.due_date) < new Date()

  const filtered = tasks.filter(t => {
    if (filter === 'all') return true
    if (filter === 'overdue') return isOverdue(t)
    return t.status === filter
  })

  const counts = {
    all:         tasks.length,
    pending:     tasks.filter(t => t.status === 'pending').length,
    in_progress: tasks.filter(t => t.status === 'in_progress').length,
    done:        tasks.filter(t => t.status === 'done').length,
    overdue:     tasks.filter(t => isOverdue(t) as boolean).length,
  }

  const selectedTask = tasks.find(t => t.id === selected)

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Tasks" />
      <main className="flex-1 overflow-y-auto">

        <div className="flex items-center justify-between px-8 py-6 border-b border-white/5">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Practice</div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Tasks</h1>
          </div>
          <button onClick={() => setShowNew(true)}
            className="bg-[#e8e8ec] text-[#08080a] font-semibold px-4 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
            + New task
          </button>
        </div>

        <div className="px-8 py-6 max-w-4xl">

          {/* Stats */}
          <div className="grid grid-cols-4 gap-3 mb-6">
            {[
              { label: 'Pending',     value: counts.pending,     color: 'text-yellow-400'  },
              { label: 'In progress', value: counts.in_progress, color: 'text-blue-400'    },
              { label: 'Done',        value: counts.done,        color: 'text-emerald-400' },
              { label: 'Overdue',     value: counts.overdue,     color: 'text-red-400'     },
            ].map(s => (
              <div key={s.label} className="bg-[#0f0f14] border border-white/5 rounded-2xl px-5 py-4">
                <div className={`font-serif text-2xl font-light mb-1 ${loading ? 'animate-pulse text-white/10' : s.color}`}>
                  {loading ? '—' : s.value}
                </div>
                <div className="text-xs text-white/25">{s.label}</div>
              </div>
            ))}
          </div>

          {/* Filter tabs */}
          <div className="flex gap-1 bg-[#0f0f14] border border-white/5 rounded-xl p-1 mb-5 w-fit">
            {['all','pending','in_progress','done','overdue'].map(f => (
              <button key={f} onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs capitalize transition-all ${filter === f ? 'bg-[#1a1a22] text-[#e8e8ec]' : 'text-white/25 hover:text-white/55'}`}>
                {f.replace('_', ' ')} {counts[f as keyof typeof counts] > 0 && f !== 'all' ? `(${counts[f as keyof typeof counts]})` : ''}
              </button>
            ))}
          </div>

          {/* Task list */}
          {loading ? (
            <div className="space-y-2">
              {[1,2,3].map(i => <div key={i} className="h-16 bg-[#0f0f14] rounded-2xl animate-pulse" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="text-5xl text-white/8 mb-4">✓</div>
              <p className="text-white/25 text-sm mb-3">No tasks {filter !== 'all' ? `with status "${filter.replace('_',' ')}"` : 'yet'}</p>
              {filter === 'all' && <button onClick={() => setShowNew(true)} className="text-xs text-[#c9a84c] hover:text-[#e8c878]">Create first task →</button>}
            </div>
          ) : (
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
              {filtered.map((task, i) => (
                <div key={task.id}>
                  <div
                    onClick={() => setSelected(selected === task.id ? null : task.id)}
                    className={`flex items-center gap-4 px-5 py-4 cursor-pointer transition-colors
                      ${selected === task.id ? 'bg-[#c9a84c]/5' : 'hover:bg-white/2'}
                      ${i < filtered.length - 1 ? 'border-b border-white/5' : ''}`}>

                    {/* Checkbox */}
                    <button
                      onClick={e => { e.stopPropagation(); handleStatus(task.id, task.status === 'done' ? 'pending' : 'done') }}
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all
                        ${task.status === 'done' ? 'bg-emerald-400 border-emerald-400' : 'border-white/20 hover:border-white/40'}`}>
                      {task.status === 'done' && <span className="text-[#08080a] text-xs">✓</span>}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className={`text-sm truncate ${task.status === 'done' ? 'line-through text-white/25' : 'text-white/65'}`}>
                        {task.title}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {task.matter_title && (
                          <span className="text-[10px] text-white/25 truncate">{String(task.matter_title)}</span>
                        )}
                        {task.due_date && (
                          <span className={`text-[10px] ${isOverdue(task) ? 'text-red-400' : 'text-white/25'}`}>
                            · Due {new Date(task.due_date).toLocaleDateString('en-KE', { day:'numeric', month:'short' })}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className={`text-[9px] px-2 py-1 rounded-full border capitalize flex-shrink-0 ${PRIORITY_STYLES[task.priority]}`}>
                      {task.priority}
                    </span>
                    <span className={`text-[9px] px-2 py-1 rounded-full border capitalize flex-shrink-0 ${STATUS_STYLES[task.status]}`}>
                      {task.status.replace('_',' ')}
                    </span>
                    <button onClick={e => { e.stopPropagation(); handleDelete(task.id) }}
                      className="text-white/15 hover:text-red-400 transition-colors text-sm flex-shrink-0">×</button>
                  </div>

                  {/* Inline detail */}
                  {selected === task.id && (
                    <div className="px-5 py-4 bg-[#c9a84c]/3 border-t border-[#c9a84c]/10">
                      {task.description && (
                        <p className="text-sm text-white/40 mb-4">{String(task.description)}</p>
                      )}
                      <div className="flex gap-2 flex-wrap">
                        <div className="text-[9px] uppercase tracking-widest text-white/20 self-center mr-2">Set status:</div>
                        {['pending','in_progress','done','cancelled'].map(s => (
                          <button key={s} onClick={() => handleStatus(task.id, s)}
                            disabled={task.status === s}
                            className={`text-xs px-3 py-1.5 rounded-lg border capitalize transition-all
                              ${task.status === s
                                ? 'border-[#c9a84c]/30 text-[#c9a84c] bg-[#c9a84c]/8 cursor-default'
                                : 'border-white/8 text-white/35 hover:border-white/20 hover:text-white/55'}`}>
                            {s.replace('_',' ')}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* New task modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-md">
            <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-6">New Task</h2>
            {error && <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl mb-4">{error}</div>}
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Task *</label>
                <input type="text" value={form.title} onChange={e => set('title', e.target.value)}
                  placeholder="e.g. File Notice of Appeal by Friday" className={inp} autoFocus />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Description</label>
                <textarea value={form.description} onChange={e => set('description', e.target.value)}
                  placeholder="Additional details..." rows={2}
                  className={inp + " resize-none"} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Priority</label>
                  <select value={form.priority} onChange={e => set('priority', e.target.value)} className={inp}>
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Due date</label>
                  <input type="date" value={form.due_date} onChange={e => set('due_date', e.target.value)} className={inp} />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Link to matter <span className="normal-case text-white/20">(optional)</span></label>
                <select value={form.matter_id} onChange={e => set('matter_id', e.target.value)} className={inp}>
                  <option value="">— No matter —</option>
                  {matters.map((m: any) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 mt-1">
                <button onClick={() => { setShowNew(false); setError('') }}
                  className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">
                  Cancel
                </button>
                <button onClick={handleCreate} disabled={!form.title.trim() || saving}
                  className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 disabled:opacity-40">
                  {saving ? 'Creating...' : 'Create task'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
