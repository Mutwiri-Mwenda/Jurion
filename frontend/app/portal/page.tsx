'use client'
import { useState } from 'react'
import Sidebar from '@/components/Sidebar'

const PORTAL_CLIENTS = [
  { id: '1', name: 'John Kamau', email: 'jkamau@gmail.com', access: true,  last_login: '2026-03-04', docs: 4, messages: 2, initials: 'JK', color: 'bg-blue-400/15 text-blue-400' },
  { id: '2', name: 'Mary Wanjiku', email: 'mwanjiku@yahoo.com', access: true, last_login: '2026-03-01', docs: 2, messages: 0, initials: 'MW', color: 'bg-purple-400/15 text-purple-400' },
  { id: '3', name: 'Peter Omondi', email: 'pomondi@gmail.com', access: false, last_login: '—', docs: 1, messages: 0, initials: 'PO', color: 'bg-emerald-400/15 text-emerald-400' },
  { id: '4', name: 'Grace Njeri', email: 'gnjeri@outlook.com', access: false, last_login: '—', docs: 0, messages: 0, initials: 'GN', color: 'bg-[#c9a84c]/15 text-[#c9a84c]' },
]

const MESSAGES = [
  { id: '1', from: 'John Kamau', text: 'When is the next hearing date?', time: '10:32 AM', unread: true },
  { id: '2', from: 'Mary Wanjiku', text: 'Thank you for the update on the estate matter.', time: 'Yesterday', unread: false },
]

const DOCS = [
  { id: '1', name: 'Plaint — Kamau v Equity Bank.pdf', client: 'John Kamau', size: '245 KB', uploaded: '2026-01-20', type: 'pdf' },
  { id: '2', name: 'Witness Statement — John Kamau.docx', client: 'John Kamau', size: '82 KB', uploaded: '2026-02-10', type: 'doc' },
  { id: '3', name: 'Probate Application — Wanjiku Estate.pdf', client: 'Mary Wanjiku', size: '310 KB', uploaded: '2026-02-05', type: 'pdf' },
]

export default function PortalPage() {
  const [tab, setTab]             = useState<'clients'|'documents'|'messages'>('clients')
  const [selectedClient, setSelectedClient] = useState<string | null>(null)
  const [activeChat, setActiveChat] = useState<string | null>(null)
  const [chatInput, setChatInput] = useState('')

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Client Portal" />
      <main className="flex-1 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 border-b border-white/5 flex-shrink-0">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Advanced</div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Client Portal</h1>
          </div>
          <button className="bg-[#e8e8ec] text-[#08080a] font-semibold px-4 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
            Invite client
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-8 py-3 border-b border-white/5 flex-shrink-0">
          {[
            { id: 'clients', label: 'Clients', count: PORTAL_CLIENTS.filter(c => c.access).length },
            { id: 'documents', label: 'Documents', count: DOCS.length },
            { id: 'messages', label: 'Messages', count: MESSAGES.filter(m => m.unread).length },
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${
                tab === t.id ? 'bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/20' : 'text-white/30 hover:text-white/60 hover:bg-white/4'
              }`}
            >
              {t.label}
              {t.count > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${tab === t.id ? 'bg-[#c9a84c]/20 text-[#c9a84c]' : 'bg-white/8 text-white/35'}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-6">

          {/* ── CLIENTS TAB ── */}
          {tab === 'clients' && (
            <div className="max-w-4xl">
              <div className="grid grid-cols-2 gap-3 mb-6">
                {[
                  { label: 'Portal access', value: PORTAL_CLIENTS.filter(c => c.access).length, color: 'text-emerald-400', bg: 'bg-emerald-400/8 border-emerald-400/15' },
                  { label: 'Pending invite', value: PORTAL_CLIENTS.filter(c => !c.access).length, color: 'text-white/40', bg: 'bg-white/4 border-white/8' },
                ].map(s => (
                  <div key={s.label} className={`border rounded-2xl px-5 py-4 ${s.bg}`}>
                    <div className={`font-serif text-3xl font-light mb-1 ${s.color}`}>{s.value}</div>
                    <div className="text-xs text-white/25">{s.label}</div>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-3">
                {PORTAL_CLIENTS.map(c => (
                  <div key={c.id}
                    onClick={() => setSelectedClient(selectedClient === c.id ? null : c.id)}
                    className={`bg-[#0f0f14] border rounded-2xl p-5 cursor-pointer transition-all ${
                      selectedClient === c.id ? 'border-[#c9a84c]/25 bg-[#c9a84c]/4' : 'border-white/5 hover:border-white/12'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center font-serif font-semibold text-sm flex-shrink-0 ${c.color}`}>{c.initials}</div>
                        <div>
                          <div className="text-sm font-medium text-white/70">{c.name}</div>
                          <div className="text-xs text-white/30">{c.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        {c.access ? (
                          <>
                            <span className="text-white/25">Last login: <span className="text-white/45">{c.last_login}</span></span>
                            <span className="text-white/25">{c.docs} docs</span>
                            {c.messages > 0 && <span className="bg-[#c9a84c]/15 text-[#c9a84c] border border-[#c9a84c]/20 px-2 py-0.5 rounded-full">{c.messages} new</span>}
                            <span className="bg-emerald-400/10 text-emerald-400 border border-emerald-400/20 px-2.5 py-1 rounded-full text-[10px]">Active</span>
                          </>
                        ) : (
                          <button className="bg-[#c9a84c] text-[#08080a] font-semibold px-4 py-1.5 rounded-lg text-xs hover:opacity-85 transition-opacity"
                            onClick={e => e.stopPropagation()}>
                            Send invite
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── DOCUMENTS TAB ── */}
          {tab === 'documents' && (
            <div className="max-w-4xl">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-sm font-medium text-white/50">{DOCS.length} documents shared with clients</h2>
                <button className="text-xs text-[#c9a84c] border border-[#c9a84c]/20 px-4 py-2 rounded-lg hover:bg-[#c9a84c]/8 transition-all">
                  Upload document
                </button>
              </div>
              <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
                <div className="grid grid-cols-[1fr_130px_80px_100px_80px] gap-4 px-5 py-3 border-b border-white/5 text-[9px] uppercase tracking-widest text-white/20">
                  <span>Document</span><span>Client</span><span>Size</span><span>Uploaded</span><span></span>
                </div>
                {DOCS.map((doc, i) => (
                  <div key={doc.id} className={`grid grid-cols-[1fr_130px_80px_100px_80px] gap-4 px-5 py-4 items-center hover:bg-white/2 transition-colors ${i < DOCS.length - 1 ? 'border-b border-white/5' : ''}`}>
                    <div className="flex items-center gap-3">
                      <div className={`text-xs font-mono px-1.5 py-0.5 rounded flex-shrink-0 ${doc.type === 'pdf' ? 'bg-red-400/15 text-red-400' : 'bg-blue-400/15 text-blue-400'}`}>
                        {doc.type.toUpperCase()}
                      </div>
                      <span className="text-sm text-white/60 truncate">{doc.name}</span>
                    </div>
                    <span className="text-xs text-white/35">{doc.client}</span>
                    <span className="text-xs text-white/25">{doc.size}</span>
                    <span className="text-xs text-white/25">{doc.uploaded}</span>
                    <button className="text-xs text-[#c9a84c] hover:text-[#e8c878] transition-colors">Share →</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── MESSAGES TAB ── */}
          {tab === 'messages' && (
            <div className="max-w-4xl flex gap-5 h-full">
              {/* Thread list */}
              <div className="w-72 flex-shrink-0">
                <div className="text-[10px] uppercase tracking-widest text-white/20 mb-3">Conversations</div>
                <div className="flex flex-col gap-2">
                  {MESSAGES.map(m => (
                    <div key={m.id} onClick={() => setActiveChat(m.id)}
                      className={`bg-[#0f0f14] border rounded-2xl p-4 cursor-pointer transition-all ${
                        activeChat === m.id ? 'border-[#c9a84c]/25' : 'border-white/5 hover:border-white/12'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-sm font-medium text-white/65">{m.from}</span>
                        <span className="text-[10px] text-white/25">{m.time}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-white/35 truncate">{m.text}</span>
                        {m.unread && <div className="w-1.5 h-1.5 rounded-full bg-[#c9a84c] flex-shrink-0" />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Chat window */}
              <div className="flex-1 bg-[#0f0f14] border border-white/5 rounded-2xl flex flex-col overflow-hidden">
                {activeChat ? (() => {
                  const msg = MESSAGES.find(m => m.id === activeChat)!
                  return (
                    <>
                      <div className="px-5 py-4 border-b border-white/5 flex items-center gap-3">
                        <div className="w-7 h-7 rounded-full bg-blue-400/15 text-blue-400 flex items-center justify-center text-xs font-semibold font-serif">
                          {msg.from[0]}
                        </div>
                        <div>
                          <div className="text-sm font-medium text-white/65">{msg.from}</div>
                          <div className="text-[10px] text-white/25">Client</div>
                        </div>
                      </div>
                      <div className="flex-1 p-5 flex flex-col gap-4 overflow-y-auto">
                        <div className="flex gap-3">
                          <div className="w-7 h-7 rounded-full bg-blue-400/15 text-blue-400 flex items-center justify-center text-xs font-semibold font-serif flex-shrink-0">
                            {msg.from[0]}
                          </div>
                          <div className="bg-[#14141a] border border-white/5 rounded-2xl px-4 py-3 text-sm text-white/60 max-w-sm">
                            {msg.text}
                          </div>
                        </div>
                      </div>
                      <div className="px-4 py-3 border-t border-white/5 flex gap-3">
                        <input type="text" value={chatInput} onChange={e => setChatInput(e.target.value)}
                          placeholder="Type a message..."
                          className="flex-1 bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"
                        />
                        <button className="bg-[#c9a84c] text-[#08080a] font-semibold px-4 py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity">
                          Send
                        </button>
                      </div>
                    </>
                  )
                })() : (
                  <div className="flex-1 flex items-center justify-center text-center">
                    <div>
                      <div className="text-3xl text-white/8 mb-3">💬</div>
                      <p className="text-sm text-white/25">Select a conversation</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}