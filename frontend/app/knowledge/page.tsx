'use client'
import { useState } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface KnowledgeResult {
  document_id: string
  name: string
  matter_id: string
  excerpt: string
  similarity: number
}

interface ChatSource {
  document_id: string
  name: string
  similarity: number
}

type Tab = 'search' | 'chat'

export default function KnowledgePage() {
  const [tab, setTab] = useState<Tab>('search')

  // Search state
  const [searchQuery, setSearchQuery]   = useState('')
  const [searchResults, setSearchResults] = useState<KnowledgeResult[]>([])
  const [searching, setSearching]       = useState(false)
  const [searched, setSearched]         = useState(false)

  // Chat state
  const [chatQuery, setChatQuery]   = useState('')
  const [chatAnswer, setChatAnswer] = useState('')
  const [chatSources, setChatSources] = useState<ChatSource[]>([])
  const [chatting, setChatting]     = useState(false)

  const search = async () => {
    if (!searchQuery.trim()) return
    setSearching(true)
    setSearched(false)
    setSearchResults([])
    try {
      const res = await api.post('/knowledge/search', { query: searchQuery, limit: 10 })
      setSearchResults(res.data.results || [])
    } catch {
      setSearchResults([])
    } finally {
      setSearching(false)
      setSearched(true)
    }
  }

  const chat = async () => {
    if (!chatQuery.trim()) return
    setChatting(true)
    setChatAnswer('')
    setChatSources([])
    try {
      const res = await api.post('/knowledge/chat', { query: chatQuery })
      setChatAnswer(res.data.answer || '')
      setChatSources(res.data.sources || [])
    } catch {
      setChatAnswer('Failed to get a response. Please try again.')
    } finally {
      setChatting(false)
    }
  }

  const inp = "w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Knowledge Base" />
      <main className="flex-1 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="px-8 py-6 border-b border-white/5 flex-shrink-0">
          <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Firm Knowledge Base</h1>
          <p className="text-white/25 text-sm mt-1">
            Search and chat with your firm's uploaded documents
          </p>
        </div>

        {/* Tabs */}
        <div className="px-8 pt-5 flex gap-1 flex-shrink-0">
          {(['search', 'chat'] as Tab[]).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-all capitalize ${
                tab === t
                  ? 'bg-[#c9a84c]/15 text-[#c9a84c] border border-[#c9a84c]/20'
                  : 'text-white/30 hover:text-white/55 border border-transparent'
              }`}>
              {t === 'search' ? 'Document Search' : 'Ask Your Docs'}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-6">

          {/* ── SEARCH TAB ── */}
          {tab === 'search' && (
            <div className="max-w-3xl space-y-5">
              <div className="flex gap-3">
                <input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && search()}
                  placeholder="Search your uploaded documents..."
                  className={inp + ' flex-1'}
                />
                <button onClick={search} disabled={searching || !searchQuery.trim()}
                  className="px-5 py-2.5 bg-[#c9a84c] text-[#08080a] text-sm font-semibold rounded-xl hover:opacity-85 disabled:opacity-40 transition-opacity flex-shrink-0">
                  {searching ? 'Searching…' : 'Search'}
                </button>
              </div>

              {searching && (
                <div className="space-y-3 animate-pulse">
                  {[1,2,3].map(i => (
                    <div key={i} className="h-20 bg-white/3 rounded-xl" />
                  ))}
                </div>
              )}

              {searched && !searching && searchResults.length === 0 && (
                <div className="text-center py-16">
                  <div className="text-white/10 text-4xl mb-3">◈</div>
                  <p className="text-white/25 text-sm">No matching content found in your documents.</p>
                  <p className="text-white/15 text-xs mt-1">
                    Upload documents from the Documents page to build your knowledge base.
                  </p>
                </div>
              )}

              {searchResults.map((r, i) => (
                <div key={i} className="bg-[#0f0f14] border border-white/5 rounded-xl p-5 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-medium text-white/75">{r.name}</div>
                    <div className="text-[10px] text-white/25 flex-shrink-0">
                      {Math.round(r.similarity * 100)}% match
                    </div>
                  </div>
                  <p className="text-xs text-white/40 leading-relaxed line-clamp-4">
                    {r.excerpt}
                  </p>
                  {r.matter_id && (
                    <div className="text-[10px] text-white/20">Linked to matter</div>
                  )}
                </div>
              ))}

              {!searched && !searching && (
                <div className="text-center py-16">
                  <div className="text-white/8 text-5xl mb-4">◈</div>
                  <p className="text-white/20 text-sm">
                    Search across all your uploaded contracts, briefs, memos, and case files.
                  </p>
                  <p className="text-white/12 text-xs mt-2">
                    Documents are automatically indexed when uploaded.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── CHAT TAB ── */}
          {tab === 'chat' && (
            <div className="max-w-3xl space-y-5">
              <div className="flex gap-3">
                <input
                  value={chatQuery}
                  onChange={e => setChatQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && chat()}
                  placeholder="Ask a question about your documents..."
                  className={inp + ' flex-1'}
                />
                <button onClick={chat} disabled={chatting || !chatQuery.trim()}
                  className="px-5 py-2.5 bg-[#c9a84c] text-[#08080a] text-sm font-semibold rounded-xl hover:opacity-85 disabled:opacity-40 transition-opacity flex-shrink-0">
                  {chatting ? 'Thinking…' : 'Ask'}
                </button>
              </div>

              {chatting && (
                <div className="space-y-2 animate-pulse">
                  {[1,2,3,4,5].map(i => (
                    <div key={i} className={`h-3.5 bg-white/5 rounded ${i%3===0?'w-1/2':i%2===0?'w-3/4':'w-full'}`} />
                  ))}
                </div>
              )}

              {chatAnswer && !chatting && (
                <div className="space-y-4">
                  <div className="bg-[#0f0f14] border border-white/5 rounded-xl p-5">
                    <div className="text-[10px] uppercase tracking-widest text-white/20 mb-3">Answer</div>
                    <p className="text-sm text-white/65 leading-relaxed whitespace-pre-wrap">{chatAnswer}</p>
                  </div>

                  {chatSources.length > 0 && (
                    <div>
                      <div className="text-[10px] uppercase tracking-widest text-white/20 mb-2">Sources used</div>
                      <div className="space-y-1.5">
                        {chatSources.map((s, i) => (
                          <div key={i} className="flex items-center gap-2 text-xs text-white/35">
                            <span className="text-white/15">◈</span>
                            <span>{s.name}</span>
                            <span className="text-white/15 text-[10px]">
                              {Math.round(s.similarity * 100)}% relevant
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!chatAnswer && !chatting && (
                <div className="text-center py-16">
                  <div className="text-white/8 text-5xl mb-4">◈</div>
                  <p className="text-white/20 text-sm">
                    Ask anything about your uploaded files.
                  </p>
                  <div className="mt-4 space-y-1.5 text-xs text-white/15">
                    <p>"What are the termination clauses in our employment contracts?"</p>
                    <p>"What was the settlement amount in the Kamau matter?"</p>
                    <p>"Summarise the key obligations in the lease agreement"</p>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </main>
    </div>
  )
}
