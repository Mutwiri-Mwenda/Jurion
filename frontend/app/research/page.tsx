'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { Suspense } from 'react'
import Sidebar from '@/components/Sidebar'
import UpgradeModal from '@/components/UpgradeModal'
import { useAuth } from '@/lib/auth'
import api from '@/lib/api'

interface Source {
  id: string; title: string; court_code: string; date: string
  url: string; citation: string; similarity: number; source_type: string; chunk_index?: number
}
interface Message {
  role: 'user'|'assistant'; content: string; sources?: Source[]; loading?: boolean
}
interface Session {
  id: string; session_id: string; title: string
  matter_id: string|null; matter_title: string|null; updated_at: string
}
interface Matter { id: string; title: string }

const simColor = (s: number) => s > 0.6 ? 'text-emerald-400' : s > 0.4 ? 'text-yellow-400' : 'text-white/30'

const FREE_DAILY_LIMIT = 4

function ResearchPage() {
  const { user } = useAuth()
  const [messages, setMessages]   = useState<Message[]>([])
  const [input, setInput]         = useState('')
  const [loading, setLoading]     = useState(false)
  const [sessionID, setSessionID] = useState(() => crypto.randomUUID())
  const [sessions, setSessions]   = useState<Session[]>([])
  const [matters, setMatters]     = useState<Matter[]>([])
  const [selectedMatter, setSelectedMatter] = useState('')
  const [showHistory, setShowHistory] = useState(true)
  const [loadingSession, setLoadingSession] = useState(false)
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [upgradeMessage, setUpgradeMessage] = useState<string | undefined>()
  const [dailyUsed, setDailyUsed]   = useState(0)
  const bottomRef    = useRef<HTMLDivElement>(null)
  const highlightRef = useRef<HTMLDivElement>(null)
  const [viewer, setViewer]           = useState<{ judgment_id: string; title: string; chunk_index: number } | null>(null)
  const [chunks, setChunks]           = useState<{ index: number; text: string }[]>([])
  const [chunksLoading, setChunksLoading] = useState(false)

  const isFree = !user?.plan || user.plan === 'free'

  useEffect(() => {
    if (!viewer) return
    setChunksLoading(true)
    api.get(`/cases/${viewer.judgment_id}/chunks`)
      .then(r => setChunks(r.data.chunks || []))
      .catch(() => setChunks([]))
      .finally(() => setChunksLoading(false))
  }, [viewer?.judgment_id])

  useEffect(() => {
    if (viewer && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [chunks, viewer])

  const loadSessions = useCallback(async () => {
    try {
      const res = await api.get('/research/sessions')
      setSessions(res.data.sessions || [])
    } catch {}
  }, [])

  useEffect(() => {
    Promise.all([api.get('/matters'), api.get('/research/sessions')])
      .then(([m, s]) => {
        setMatters(m.data.matters || [])
        setSessions(s.data.sessions || [])
      }).catch(console.error)
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const saveSession = async (sid: string, firstMessage: string) => {
    try {
      await api.post('/research/sessions', {
        session_id: sid,
        title:      firstMessage.slice(0, 80),
        matter_id:  selectedMatter || undefined,
      })
      await loadSessions()
    } catch {}
  }

  const loadSession = async (session: Session) => {
    setLoadingSession(true)
    try {
      const res = await api.get(`/research/sessions/${session.session_id}`)
      const msgs: Message[] = (res.data.messages || []).map((m: any) => ({
        role:    m.role,
        content: m.content,
        sources: m.sources ? (typeof m.sources === 'string' ? JSON.parse(m.sources) : m.sources) : undefined,
      }))
      setMessages(msgs)
      setSessionID(session.session_id)
      setSelectedMatter(session.matter_id || '')
    } catch {} finally { setLoadingSession(false) }
  }

  const newSession = () => {
    setMessages([])
    setSessionID(crypto.randomUUID())
    setSelectedMatter('')
  }

  const deleteSession = async (e: React.MouseEvent, sid: string) => {
    e.stopPropagation()
    await api.delete(`/research/sessions/${sid}`)
    await loadSessions()
  }

  const send = async () => {
    if (!input.trim() || loading) return
    const msg = input.trim()
    setInput('')
    const isFirst = messages.length === 0
    setMessages(p => [...p, { role: 'user', content: msg }, { role: 'assistant', content: '', loading: true }])
    setLoading(true)
    try {
      const res = await api.post('/research/chat', {
        query:      msg,
        session_id: sessionID,
        matter_id:  selectedMatter || undefined,
      })
      setMessages(p => [...p.slice(0,-1), {
        role: 'assistant',
        content: res.data.answer || '',
        sources: res.data.sources,
      }])
      if (isFree) setDailyUsed(d => d + 1)
      if (isFirst) await saveSession(sessionID, msg)
    } catch (err: any) {
      setMessages(p => p.slice(0, -1))
      if (err.response?.status === 429) {
        const limitType = err.response.data?.error?.toLowerCase().includes('session')
          ? 'monthly session'
          : 'daily message'
        setUpgradeMessage(
          limitType === 'daily message'
            ? `You've used all ${FREE_DAILY_LIMIT} free research queries today. Upgrade to keep going.`
            : "You've reached your monthly session limit. Upgrade for more sessions."
        )
        setShowUpgrade(true)
      } else {
        setMessages(p => [...p, { role: 'assistant', content: 'Request failed. Please try again.' }])
      }
    } finally { setLoading(false) }
  }

  const grouped = sessions.reduce((acc: Record<string, Session[]>, s) => {
    const d = new Date(s.updated_at)
    const today = new Date()
    const yesterday = new Date(today); yesterday.setDate(today.getDate()-1)
    const key = d.toDateString() === today.toDateString() ? 'Today'
              : d.toDateString() === yesterday.toDateString() ? 'Yesterday'
              : d.toLocaleDateString('en-KE', { day:'numeric', month:'short' })
    if (!acc[key]) acc[key] = []
    acc[key].push(s)
    return acc
  }, {})

  const SUGGESTIONS = [
    'What are the grounds for unfair termination under Kenyan law?',
    'How have courts interpreted adverse possession in Kenya?',
    'Constitutional right to fair hearing — key cases',
    'What is required to prove malicious prosecution?',
    'Land acquisition and compensation under the Land Act 2012',
    'Director\'s liability under the Companies Act 2015',
  ]

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Research" />

      {/* History sidebar */}
      {showHistory && (
        <div className="w-60 border-r border-white/5 flex flex-col flex-shrink-0">
          <div className="px-4 py-4 border-b border-white/5 flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-widest text-white/20">History</span>
            <button onClick={newSession} className="text-[10px] text-[#c9a84c] hover:text-[#e8c878] transition-colors">+ New</button>
          </div>
          <div className="flex-1 overflow-y-auto py-2">
            {loadingSession && <div className="px-4 py-2 text-xs text-white/20 animate-pulse">Loading...</div>}
            {Object.entries(grouped).map(([date, group]) => (
              <div key={date}>
                <div className="px-4 py-2 text-[9px] uppercase tracking-widest text-white/15">{date}</div>
                {group.map(s => (
                  <div key={s.id} onClick={() => loadSession(s)}
                    className={`group flex items-center gap-2 px-4 py-2.5 cursor-pointer hover:bg-white/3 transition-colors
                      ${s.session_id === sessionID ? 'bg-[#c9a84c]/5 border-r-2 border-[#c9a84c]/40' : ''}`}>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-white/45 truncate group-hover:text-white/65">{s.title}</div>
                      {s.matter_title && <div className="text-[9px] text-white/20 truncate">{String(s.matter_title)}</div>}
                    </div>
                    <button onClick={e => deleteSession(e, s.session_id)}
                      className="opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 transition-all">×</button>
                  </div>
                ))}
              </div>
            ))}
            {sessions.length === 0 && (
              <div className="px-4 py-8 text-center text-white/15 text-xs">No history yet</div>
            )}
          </div>
        </div>
      )}

      {/* Main chat */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-white/5 flex-shrink-0">
          <button onClick={() => setShowHistory(h => !h)}
            className="text-white/20 hover:text-white/55 transition-colors text-base">☰</button>
          <select value={selectedMatter} onChange={e => setSelectedMatter(e.target.value)}
            className="bg-[#14141a] border border-white/8 rounded-lg px-3 py-1.5 text-xs text-white/35 outline-none focus:border-[#c9a84c]/40">
            <option value="">All matters</option>
            {matters.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
          </select>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center pb-16">
              <div className="text-[10px] uppercase tracking-widest text-[#c9a84c] mb-4">Jurion AI</div>
              <h2 className="font-serif font-light text-4xl text-[#e8e8ec] mb-3">Legal Research</h2>
              <p className="text-white/25 text-sm max-w-md mb-8">
                Ask anything about Kenyan law — cases, statutes, constitutional principles, all in one answer
              </p>
              <div className="grid grid-cols-1 gap-2 w-full max-w-lg">
                {SUGGESTIONS.map(q => (
                  <button key={q} onClick={() => setInput(q)}
                    className="text-left text-xs text-white/30 hover:text-white/55 px-4 py-2.5 rounded-xl border border-white/5 hover:border-white/10 transition-all">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`${m.role === 'user' ? 'max-w-[55%]' : 'w-full max-w-[85%]'}`}>
                <div className={`rounded-2xl px-5 py-3.5 text-sm leading-relaxed whitespace-pre-wrap
                  ${m.role === 'user'
                    ? 'bg-[#c9a84c]/15 text-[#e8e8ec]'
                    : 'bg-[#0f0f14] text-white/65'}`}>
                  {m.loading ? (
                    <div className="flex gap-1.5 py-1">
                      {[0,1,2].map(i => (
                        <div key={i} className="w-1.5 h-1.5 bg-white/20 rounded-full animate-bounce"
                          style={{animationDelay:`${i*0.15}s`}} />
                      ))}
                    </div>
                  ) : m.content}
                </div>

                {/* Sources */}
                {m.sources && m.sources.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <div className="text-[9px] uppercase tracking-widest text-white/20 px-1 mb-2">Sources used</div>
                    {m.sources.map((s, j) => (
                      <div key={j} className="bg-[#0a0a0f] border border-white/5 rounded-xl px-4 py-2.5 flex items-center gap-3">
                        {s.source_type === 'legislation' ? (
                          <span className="text-[9px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 whitespace-nowrap">
                            {s.title.includes('Constitution') ? 'Constitution' : 'Statute'}
                          </span>
                        ) : (
                          <span className="text-[9px] font-mono text-[#c9a84c]">{s.court_code}</span>
                        )}
                        <span className="text-xs text-white/40 flex-1 truncate">{s.title}</span>
                        <span className={`text-[9px] ${simColor(s.similarity)}`}>{Math.round(s.similarity*100)}%</span>
                        {s.source_type === 'case' && s.id && (
                          <button
                            onClick={() => setViewer({ judgment_id: s.id, title: s.title, chunk_index: s.chunk_index ?? 0 })}
                            className="text-[9px] text-[#c9a84c] hover:text-[#e8c878] transition-colors whitespace-nowrap">
                            View ¶ →
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="px-6 py-4 border-t border-white/5 flex-shrink-0">
          {/* Daily query counter for free users */}
          {isFree && (
            <div className={`flex items-center justify-between mb-3 px-3 py-2 rounded-lg text-xs
              ${dailyUsed >= FREE_DAILY_LIMIT
                ? 'bg-red-500/10 border border-red-500/20 text-red-400'
                : dailyUsed >= FREE_DAILY_LIMIT - 1
                ? 'bg-yellow-500/10 border border-yellow-500/15 text-yellow-400'
                : 'bg-white/3 border border-white/5 text-white/30'}`}>
              <span>
                {dailyUsed >= FREE_DAILY_LIMIT
                  ? 'Daily limit reached — upgrade to continue'
                  : `${FREE_DAILY_LIMIT - dailyUsed} of ${FREE_DAILY_LIMIT} free queries remaining today`}
              </span>
              <button onClick={() => { setUpgradeMessage(undefined); setShowUpgrade(true) }}
                className="text-[#c9a84c] hover:text-[#e8c878] transition-colors ml-3 whitespace-nowrap">
                Upgrade ↑
              </button>
            </div>
          )}
          <div className="flex gap-3 items-end">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }}}
              placeholder="Ask about Kenyan case law, statutes, or constitutional principles..."
              rows={1}
              disabled={isFree && dailyUsed >= FREE_DAILY_LIMIT}
              className="flex-1 bg-[#14141a] border border-white/8 rounded-xl px-4 py-3 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 resize-none transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              style={{minHeight: '44px', maxHeight: '120px'}}
            />
            <button onClick={send} disabled={!input.trim() || loading || (isFree && dailyUsed >= FREE_DAILY_LIMIT)}
              className="bg-[#c9a84c] text-[#08080a] px-5 py-3 rounded-xl text-sm font-bold hover:opacity-85 disabled:opacity-40 transition-opacity flex-shrink-0">
              {loading ? '...' : '→'}
            </button>
          </div>
          <div className="text-[9px] text-white/15 mt-2 text-center">
            Searches cases + Constitution + Laws of Kenya simultaneously · Enter to send · Shift+Enter for new line
          </div>
        </div>
      </main>

      {showUpgrade && (
        <UpgradeModal
          message={upgradeMessage}
          onClose={() => setShowUpgrade(false)}
        />
      )}

      {/* Paragraph Viewer Panel */}
      {viewer && (
        <div className="fixed inset-0 z-50 flex items-stretch justify-end">
          <div className="w-full max-w-2xl bg-[#0f0f14] border-l border-white/5 flex flex-col shadow-2xl">
            {/* Header */}
            <div className="px-6 py-4 border-b border-white/5 flex items-start justify-between flex-shrink-0">
              <div className="flex-1 min-w-0 pr-4">
                <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Judgment Viewer</div>
                <div className="text-sm text-white/65 truncate">{viewer.title}</div>
              </div>
              <button onClick={() => setViewer(null)}
                className="text-white/25 hover:text-white/60 transition-colors text-xl flex-shrink-0">×</button>
            </div>

            {/* Chunks */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {chunksLoading ? (
                <div className="space-y-3 animate-pulse">
                  {[1,2,3,4,5].map(i => <div key={i} className="h-16 bg-white/3 rounded-xl" />)}
                </div>
              ) : chunks.length === 0 ? (
                <div className="text-center py-16 text-white/20 text-sm">No content available</div>
              ) : chunks.map((ch) => {
                const isHighlighted = ch.index === viewer!.chunk_index
                return (
                  <div
                    key={ch.index}
                    ref={isHighlighted ? highlightRef : null}
                    className={`rounded-xl px-4 py-3 text-sm leading-relaxed transition-all border
                      ${isHighlighted
                        ? 'bg-[#c9a84c]/10 border-[#c9a84c]/30 text-white/80'
                        : 'bg-white/2 border-white/4 text-white/40 hover:border-white/8 hover:text-white/55'}`}>
                    {isHighlighted && (
                      <div className="text-[9px] text-[#c9a84c] uppercase tracking-widest mb-2">Cited paragraph</div>
                    )}
                    <div className="text-[10px] text-white/20 mb-1">¶ {ch.index + 1}</div>
                    {ch.text}
                  </div>
                )
              })}
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-white/5 flex items-center justify-between flex-shrink-0">
              <div className="text-[10px] text-white/20">{chunks.length} paragraphs</div>
              <a href={`/cases/${viewer!.judgment_id}`}
                className="text-[10px] text-[#c9a84c] hover:text-[#e8c878] transition-colors">
                Full case analysis →
              </a>
            </div>
          </div>

          {/* Backdrop */}
          <div className="flex-1 cursor-pointer" onClick={() => setViewer(null)} />
        </div>
      )}
    </div>
  )
}

export default function Page() {
  return <Suspense><ResearchPage /></Suspense>
}
