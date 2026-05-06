'use client'
import { useState, useEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

const TABS = ['Summary','Facts','Parties & Counsel','Legal Issues','Holding','Notes','Related Cases']

interface Judgment {
  id: string
  title: string
  url: string
  court_code: string
  citation: any
  date: any
  judges: any
  full_text: string
}

interface Matter { id: string; title: string }

export default function CaseDetailPage() {
  const { id } = useParams()
  const router  = useRouter()

  const [judgment, setJudgment]     = useState<Judgment | null>(null)
  const [loading, setLoading]       = useState(true)
  const [tab, setTab]               = useState('Summary')
  const [tabContent, setTabContent] = useState<Record<string, string>>({})
  const [tabLoading, setTabLoading] = useState<Record<string, boolean>>({})
  const [notes, setNotes]           = useState('')
  const [matters, setMatters]       = useState<Matter[]>([])
  const [selectedMatter, setSelectedMatter] = useState('')
  const [saving, setSaving]         = useState(false)
  const [saved, setSaved]           = useState(false)
  const [copied, setCopied]         = useState(false)
  const [chatOpen, setChatOpen]     = useState(false)
  const [chatMessages, setChatMessages] = useState<{role:string,content:string}[]>([])
  const [chatInput, setChatInput]   = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const chatRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    Promise.all([
      api.get(`/research/judgments/${id}`),
      api.get('/matters'),
    ]).then(([j, m]) => {
      setJudgment(j.data)
      setMatters(m.data.matters || [])
    }).catch(console.error)
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (!judgment || tab === 'Notes' || tab === 'Related Cases') return
    if (tabContent[tab]) return
    generateTab(tab)
  }, [tab, judgment])

  const generateTab = async (tabName: string) => {
    if (!judgment?.id) return
    setTabLoading(t => ({ ...t, [tabName]: true }))
    try {
      const res = await api.post('/research/analyze', {
        judgment_id: judgment.id,
        tab:         tabName,
      })
      setTabContent(t => ({ ...t, [tabName]: res.data.content || '' }))
    } catch {
      setTabContent(t => ({ ...t, [tabName]: 'Failed to generate. Please try again.' }))
    } finally {
      setTabLoading(t => ({ ...t, [tabName]: false }))
    }
  }

  const copyCitation = () => {
    navigator.clipboard.writeText(judgment?.title || '')
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const saveToMatter = async () => {
    if (!selectedMatter || !judgment) return
    setSaving(true)
    try {
      await api.post('/matters/' + selectedMatter + '/cases', {
        judgment_id: judgment.id,
        title:       judgment.title,
        url:         judgment.url,
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch { } finally { setSaving(false) }
  }

  const sendChat = async () => {
    if (!chatInput.trim() || chatLoading) return
    const msg = chatInput.trim()
    setChatInput('')
    setChatMessages(m => [...m, { role: 'user', content: msg }])
    setChatLoading(true)
    try {
      const res = await api.post('/research/chat', {
        message:    `Regarding the case "${judgment?.title}":\n\n${msg}\n\nContext:\n${judgment?.full_text?.slice(0,6000)}`,
        session_id: `counsel-${id}`,
      })
      setChatMessages(m => [...m, { role: 'assistant', content: res.data.response || res.data.message }])
    } catch {
      setChatMessages(m => [...m, { role: 'assistant', content: 'Failed to respond. Please try again.' }])
    } finally {
      setChatLoading(false)
      setTimeout(() => chatRef.current?.scrollTo({ top: 9999, behavior: 'smooth' }), 100)
    }
  }

  if (loading) return (
    <div className="flex h-screen bg-[#08080a]">
      <Sidebar active="Research" />
      <main className="flex-1 flex items-center justify-center">
        <div className="text-white/20 animate-pulse font-serif text-lg">Loading case...</div>
      </main>
    </div>
  )

  if (!judgment) return (
    <div className="flex h-screen bg-[#08080a]">
      <Sidebar active="Research" />
      <main className="flex-1 flex items-center justify-center">
        <div className="text-white/20">Case not found</div>
      </main>
    </div>
  )

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Research" />
      <main className="flex-1 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="px-8 py-5 border-b border-white/5 flex-shrink-0">
          <button onClick={() => router.back()} className="text-[10px] text-white/25 hover:text-white/55 mb-3 transition-colors">← Back to research</button>
          <div className="flex items-start justify-between gap-6">
            <div className="flex-1 min-w-0">
              <span className="text-[9px] px-2 py-1 rounded-full bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/20 mb-2 inline-block">
                {judgment.court_code}
              </span>
              <h1 className="font-serif font-light text-lg text-[#e8e8ec] leading-snug mt-1">{judgment.title}</h1>
            </div>
            <div className="flex gap-2 flex-shrink-0 flex-wrap justify-end">
              <button onClick={copyCitation}
                className="text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/35 hover:text-white/60 hover:border-white/20 transition-all">
                {copied ? '✓ Copied' : 'Copy citation'}
              </button>
              {judgment.url && (
                <a href={judgment.url} target="_blank" rel="noopener noreferrer"
                  className="text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/35 hover:text-white/60 hover:border-white/20 transition-all">
                  Kenya Law ↗
                </a>
              )}
              <button onClick={() => setChatOpen(!chatOpen)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-all
                  ${chatOpen ? 'border-[#c9a84c]/40 text-[#c9a84c] bg-[#c9a84c]/8' : 'border-[#c9a84c]/20 text-[#c9a84c] hover:bg-[#c9a84c]/8'}`}>
                AI Counsel
              </button>
            </div>
          </div>
          {/* Save to matter */}
          <div className="flex items-center gap-2 mt-3">
            <select value={selectedMatter} onChange={e => setSelectedMatter(e.target.value)}
              className="bg-[#14141a] border border-white/8 rounded-lg px-3 py-1.5 text-xs text-white/35 outline-none focus:border-[#c9a84c]/40 transition-colors">
              <option value="">Save to matter...</option>
              {matters.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
            <button onClick={saveToMatter} disabled={!selectedMatter || saving}
              className="text-xs px-4 py-1.5 rounded-lg bg-[#e8e8ec] text-[#08080a] font-semibold hover:opacity-85 disabled:opacity-40 transition-opacity">
              {saved ? '✓ Saved' : saving ? '...' : 'Save'}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 overflow-hidden">

          {/* Tabs + content */}
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex border-b border-white/5 px-8 overflow-x-auto flex-shrink-0">
              {TABS.map(t => (
                <button key={t} onClick={() => setTab(t)}
                  className={`px-4 py-3 text-xs whitespace-nowrap border-b-2 transition-all
                    ${tab === t ? 'border-[#c9a84c] text-[#c9a84c]' : 'border-transparent text-white/25 hover:text-white/50'}`}>
                  {t}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 max-w-3xl">
              {tab === 'Notes' ? (
                <div>
                  <p className="text-xs text-white/25 mb-4">Private notes — only visible to you.</p>
                  <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={10}
                    placeholder="e.g. Relevant to Kamili Kali land matter. Distinguish on facts because..."
                    className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-3 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 resize-none" />
                  <button className="mt-3 bg-[#e8e8ec] text-[#08080a] font-semibold px-5 py-2 rounded-lg text-sm hover:opacity-85">
                    Save notes
                  </button>
                </div>
              ) : tab === 'Related Cases' ? (
                <div className="text-center py-16">
                  <div className="text-4xl text-white/8 mb-4">◎</div>
                  <p className="text-white/25 text-sm">Related cases coming soon</p>
                  <p className="text-white/15 text-xs mt-2">Requires full KEHC citation extraction</p>
                </div>
              ) : tabLoading[tab] ? (
                <div className="space-y-3 animate-pulse pt-2">
                  {[1,2,3,4,5].map(i => (
                    <div key={i} className={`h-3.5 bg-white/5 rounded ${i % 3 === 0 ? 'w-2/3' : 'w-full'}`} />
                  ))}
                  <div className="mt-6 space-y-3">
                    {[1,2,3].map(i => <div key={i} className="h-3.5 bg-white/5 rounded w-full" />)}
                  </div>
                </div>
              ) : tabContent[tab] ? (
                <p className="text-sm text-white/55 leading-relaxed whitespace-pre-wrap">{tabContent[tab]}</p>
              ) : (
                <div className="text-center py-16">
                  <button onClick={() => generateTab(tab)}
                    className="text-sm text-[#c9a84c] hover:text-[#e8c878] transition-colors">
                    Generate {tab} →
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* AI Counsel panel */}
          {chatOpen && (
            <div className="w-80 border-l border-white/5 flex flex-col flex-shrink-0">
              <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-[#e8e8ec]">AI Counsel</div>
                  <div className="text-[10px] text-white/25">Ask about this case</div>
                </div>
                <button onClick={() => setChatOpen(false)} className="text-white/20 hover:text-white/55 text-lg leading-none">×</button>
              </div>
              <div ref={chatRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                {chatMessages.length === 0 && (
                  <div className="space-y-2 pt-2">
                    {['How does this apply to a land dispute?','What is the ratio decidendi?','Can this be distinguished?','What statutes were applied?'].map(q => (
                      <button key={q} onClick={() => setChatInput(q)}
                        className="block w-full text-left text-[10px] text-white/30 hover:text-white/55 px-3 py-2 rounded-lg border border-white/5 hover:border-white/10 transition-all">
                        {q}
                      </button>
                    ))}
                  </div>
                )}
                {chatMessages.map((m, i) => (
                  <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[90%] rounded-xl px-3 py-2.5 text-xs leading-relaxed
                      ${m.role === 'user' ? 'bg-[#c9a84c]/15 text-[#e8e8ec]' : 'bg-[#14141a] text-white/55'}`}>
                      {m.content}
                    </div>
                  </div>
                ))}
                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="bg-[#14141a] rounded-xl px-3 py-2.5 flex gap-1">
                      {[0,1,2].map(i => <div key={i} className="w-1.5 h-1.5 bg-white/20 rounded-full animate-bounce" style={{animationDelay:`${i*0.15}s`}} />)}
                    </div>
                  </div>
                )}
              </div>
              <div className="px-4 py-3 border-t border-white/5">
                <div className="flex gap-2">
                  <input type="text" value={chatInput} onChange={e => setChatInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && sendChat()}
                    placeholder="Ask about this case..."
                    className="flex-1 bg-[#14141a] border border-white/8 rounded-lg px-3 py-2 text-xs text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40" />
                  <button onClick={sendChat} disabled={!chatInput.trim() || chatLoading}
                    className="bg-[#c9a84c] text-[#08080a] px-3 py-2 rounded-lg text-xs font-bold hover:opacity-85 disabled:opacity-40">→</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
