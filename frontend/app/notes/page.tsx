'use client'
import { useState, useEffect, useRef } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface Note {
  id: string; matter_id: string|null; title: string
  content: string; created_at: string; updated_at: string
}
interface Matter { id: string; title: string }

export default function NotesPage() {
  const [notes, setNotes]         = useState<Note[]>([])
  const [matters, setMatters]     = useState<Matter[]>([])
  const [selected, setSelected]   = useState<Note|null>(null)
  const [title, setTitle]         = useState('')
  const [content, setContent]     = useState('')
  const [matterFilter, setMatterFilter] = useState('')
  const [saving, setSaving]       = useState(false)
  const [saved, setSaved]         = useState(false)
  const [loading, setLoading]     = useState(true)
  const saveTimer = useRef<any>(null)

  useEffect(() => {
    Promise.all([api.get('/notes'), api.get('/matters')])
      .then(([n, m]) => {
        setNotes(n.data.notes || [])
        setMatters(m.data.matters || [])
      }).finally(() => setLoading(false))
  }, [])

  const filtered = matterFilter
    ? notes.filter(n => n.matter_id === matterFilter)
    : notes

  const selectNote = (note: Note) => {
    setSelected(note)
    setTitle(note.title)
    setContent(note.content)
  }

  const newNote = async () => {
    const res = await api.post('/notes', {
      title:     'Untitled',
      content:   '',
      matter_id: matterFilter || undefined,
    })
    const note: Note = {
      id: res.data.id, title: 'Untitled', content: '',
      matter_id: matterFilter || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    setNotes(p => [note, ...p])
    selectNote(note)
  }

  const deleteNote = async (id: string) => {
    await api.delete(`/notes/${id}`)
    setNotes(p => p.filter(n => n.id !== id))
    if (selected?.id === id) {
      setSelected(null); setTitle(''); setContent('')
    }
  }

  // Auto-save with debounce
  const handleChange = (newTitle: string, newContent: string) => {
    setTitle(newTitle)
    setContent(newContent)
    if (!selected) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      setSaving(true)
      try {
        await api.put(`/notes/${selected.id}`, { title: newTitle, content: newContent })
        setNotes(p => p.map(n => n.id === selected.id
          ? { ...n, title: newTitle, content: newContent, updated_at: new Date().toISOString() }
          : n
        ))
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      } finally { setSaving(false) }
    }, 800)
  }

  const inp = "bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Notes" />

      {/* Notes list */}
      <div className="w-64 border-r border-white/5 flex flex-col flex-shrink-0">
        <div className="px-4 py-4 border-b border-white/5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] uppercase tracking-widest text-white/20">Notes</span>
            <button onClick={newNote}
              className="text-[10px] text-[#c9a84c] hover:text-[#e8c878] transition-colors">+ New</button>
          </div>
          <select value={matterFilter} onChange={e => setMatterFilter(e.target.value)}
            className="w-full bg-[#14141a] border border-white/8 rounded-lg px-3 py-1.5 text-xs text-white/35 outline-none focus:border-[#c9a84c]/40">
            <option value="">All matters</option>
            {matters.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {loading && (
            <div className="space-y-2 px-4 pt-2">
              {[1,2,3].map(i => <div key={i} className="h-12 bg-white/3 rounded-xl animate-pulse" />)}
            </div>
          )}
          {!loading && filtered.length === 0 && (
            <div className="px-4 py-8 text-center">
              <div className="text-white/15 text-xs">No notes yet</div>
              <button onClick={newNote} className="mt-3 text-xs text-[#c9a84c] hover:text-[#e8c878]">
                Create first note
              </button>
            </div>
          )}
          {filtered.map(note => (
            <div key={note.id}
              onClick={() => selectNote(note)}
              className={`group px-4 py-3 cursor-pointer hover:bg-white/3 transition-colors border-r-2
                ${selected?.id === note.id ? 'bg-[#c9a84c]/5 border-[#c9a84c]/40' : 'border-transparent'}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-white/60 truncate font-medium">{note.title}</div>
                  <div className="text-[10px] text-white/25 truncate mt-0.5">
                    {note.content ? note.content.slice(0,60) : 'Empty note'}
                  </div>
                  <div className="text-[9px] text-white/15 mt-1">
                    {new Date(note.updated_at).toLocaleDateString('en-KE', { day:'numeric', month:'short' })}
                  </div>
                </div>
                <button onClick={e => { e.stopPropagation(); deleteNote(note.id) }}
                  className="opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 transition-all text-sm mt-0.5">
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Editor */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center">
            <div className="text-4xl text-white/5 mb-4">✎</div>
            <p className="text-white/20 text-sm mb-4">Select a note or create a new one</p>
            <button onClick={newNote}
              className="text-sm text-[#c9a84c] hover:text-[#e8c878] transition-colors">
              + New note
            </button>
          </div>
        ) : (
          <>
            <div className="px-8 py-4 border-b border-white/5 flex items-center justify-between flex-shrink-0">
              <input
                value={title}
                onChange={e => handleChange(e.target.value, content)}
                placeholder="Note title..."
                className="bg-transparent text-lg font-serif text-[#e8e8ec] outline-none placeholder-white/20 flex-1"
              />
              <div className="flex items-center gap-3">
                {/* Matter link */}
                <select
                  value={selected.matter_id || ''}
                  onChange={async e => {
                    const mid = e.target.value
                    await api.put(`/notes/${selected.id}`, { title, content, matter_id: mid || null })
                    setSelected(s => s ? { ...s, matter_id: mid || null } : s)
                    setNotes(p => p.map(n => n.id === selected.id ? { ...n, matter_id: mid || null } : n))
                  }}
                  className="bg-[#14141a] border border-white/8 rounded-lg px-3 py-1.5 text-xs text-white/35 outline-none focus:border-[#c9a84c]/40">
                  <option value="">No matter</option>
                  {matters.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
                </select>
                <span className="text-[10px] text-white/20">
                  {saving ? 'Saving...' : saved ? '✓ Saved' : ''}
                </span>
              </div>
            </div>
            <textarea
              value={content}
              onChange={e => handleChange(title, e.target.value)}
              placeholder="Start writing your note..."
              className="flex-1 bg-transparent px-8 py-6 text-sm text-white/60 leading-relaxed outline-none resize-none placeholder-white/15"
            />
            <div className="px-8 py-2 border-t border-white/5 flex items-center justify-between">
              <span className="text-[9px] text-white/15">{content.length} characters · Auto-saves as you type</span>
              <span className="text-[9px] text-white/15">
                {new Date(selected.updated_at).toLocaleString('en-KE')}
              </span>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
