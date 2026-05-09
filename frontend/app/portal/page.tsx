'use client'
import { useState, useEffect, useRef } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

const API = 'http://localhost:8080'

interface PortalClient {
  id: string
  full_name: string
  portal_email: string
  portal_access: boolean
  pending: boolean
  last_login: string | null
  unread_messages: number
  document_count: number
}

interface Message {
  id: string
  sender: string
  message: string
  read: boolean
  created_at: string
}

interface ClientDoc {
  id: string
  name: string
  file_size: number
  file_type: string
  created_at: string
  client_name: string
  matter_title: string
}

const fileSize = (b: number) => b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`

export default function PortalPage() {
  const [tab, setTab]               = useState<'clients' | 'messages' | 'documents'>('clients')
  const [clients, setClients]       = useState<PortalClient[]>([])
  const [docs, setDocs]             = useState<ClientDoc[]>([])
  const [loading, setLoading]       = useState(true)
  const [activeClient, setActive]   = useState<PortalClient | null>(null)
  const [messages, setMessages]     = useState<Message[]>([])
  const [msgLoading, setMsgLoading] = useState(false)
  const [chatInput, setChatInput]   = useState('')
  const [sending, setSending]       = useState(false)
  const msgRef                      = useRef<HTMLDivElement>(null)

  // Invite modal
  const [showInvite, setShowInvite]     = useState(false)
  const [inviteClient, setInviteClient] = useState<PortalClient | null>(null)
  const [inviteEmail, setInviteEmail]   = useState('')
  const [inviteURL, setInviteURL]       = useState('')
  const [inviting, setInviting]         = useState(false)
  const [inviteError, setInviteError]   = useState('')

  const activeCount  = clients.filter(c => c.portal_access && !c.pending).length
  const pendingCount = clients.filter(c => c.pending).length
  const unreadTotal  = clients.reduce((s, c) => s + c.unread_messages, 0)

  useEffect(() => {
    fetchClients()
    fetchDocs()
  }, [])

  useEffect(() => {
    if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight
  }, [messages])

  const fetchClients = async () => {
    try {
      const res = await api.get('/portal/management')
      setClients(res.data.clients || [])
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }

  const fetchDocs = async () => {
    try {
      const res = await api.get('/portal/management/documents')
      setDocs(res.data.documents || [])
    } catch { /* ignore */ }
  }

  const selectClient = async (client: PortalClient) => {
    setActive(client)
    setTab('messages')
    setMsgLoading(true)
    try {
      const res = await api.get(`/clients/${client.id}/messages`)
      setMessages(res.data.messages || [])
    } catch { /* ignore */ }
    finally { setMsgLoading(false) }
    // Mark as read locally
    setClients(prev => prev.map(c => c.id === client.id ? { ...c, unread_messages: 0 } : c))
  }

  const sendMessage = async () => {
    if (!chatInput.trim() || !activeClient) return
    setSending(true)
    try {
      await api.post(`/clients/${activeClient.id}/messages`, { message: chatInput })
      setMessages(m => [...m, {
        id: Date.now().toString(), sender: 'advocate',
        message: chatInput, read: true, created_at: new Date().toISOString()
      }])
      setChatInput('')
    } catch { /* ignore */ }
    finally { setSending(false) }
  }

  const openInvite = (client: PortalClient) => {
    setInviteClient(client)
    setInviteEmail(client.portal_email || '')
    setInviteURL('')
    setInviteError('')
    setShowInvite(true)
  }

  const generateInvite = async () => {
    if (!inviteClient || !inviteEmail) return
    setInviting(true); setInviteError('')
    try {
      const res = await api.post(`/clients/${inviteClient.id}/invite`, { email: inviteEmail })
      setInviteURL(res.data.invite_url)
      fetchClients()
    } catch (err: any) {
      setInviteError(err.response?.data?.error || 'Failed to generate invite')
    } finally { setInviting(false) }
  }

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
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-8 py-3 border-b border-white/5 flex-shrink-0">
          {[
            { id: 'clients',   label: 'Clients',   count: activeCount + pendingCount },
            { id: 'messages',  label: 'Messages',  count: unreadTotal },
            { id: 'documents', label: 'Client Uploads', count: docs.length },
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${
                tab === t.id
                  ? 'bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/20'
                  : 'text-white/30 hover:text-white/60 hover:bg-white/4'
              }`}>
              {t.label}
              {t.count > 0 && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                  tab === t.id ? 'bg-[#c9a84c]/20 text-[#c9a84c]' : 'bg-white/8 text-white/35'
                }`}>{t.count}</span>
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-hidden">

          {/* ── CLIENTS TAB ── */}
          {tab === 'clients' && (
            <div className="h-full overflow-y-auto px-8 py-6">
              <div className="max-w-4xl">
                <div className="grid grid-cols-3 gap-3 mb-6">
                  {[
                    { label: 'Active',  value: activeCount,  color: 'text-emerald-400', bg: 'bg-emerald-400/8 border-emerald-400/15' },
                    { label: 'Pending invite', value: pendingCount, color: 'text-yellow-400', bg: 'bg-yellow-400/8 border-yellow-400/15' },
                    { label: 'Unread messages', value: unreadTotal, color: 'text-[#c9a84c]', bg: 'bg-[#c9a84c]/8 border-[#c9a84c]/15' },
                  ].map(s => (
                    <div key={s.label} className={`border rounded-2xl px-5 py-4 ${s.bg}`}>
                      <div className={`font-serif text-3xl font-light mb-1 ${s.color}`}>{s.value}</div>
                      <div className="text-xs text-white/25">{s.label}</div>
                    </div>
                  ))}
                </div>

                {loading ? (
                  <div className="space-y-3">
                    {[1,2,3].map(i => <div key={i} className="h-16 bg-white/3 rounded-2xl animate-pulse" />)}
                  </div>
                ) : clients.length === 0 ? (
                  <div className="text-center py-16 text-white/25 text-sm">
                    No clients yet. Add clients from the Clients page.
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {clients.map(c => (
                      <div key={c.id}
                        className="bg-[#0f0f14] border border-white/5 rounded-2xl p-5 hover:border-white/10 transition-all">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-[#c9a84c]/10 text-[#c9a84c] flex items-center justify-center font-serif font-semibold text-sm flex-shrink-0">
                              {c.full_name[0]}
                            </div>
                            <div>
                              <div className="text-sm font-medium text-white/70">{c.full_name}</div>
                              <div className="text-xs text-white/30">{c.portal_email || 'No portal email'}</div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            {c.portal_access && !c.pending && (
                              <>
                                {c.last_login && (
                                  <span className="text-[10px] text-white/25 hidden md:block">
                                    Last login {new Date(c.last_login).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}
                                  </span>
                                )}
                                {c.unread_messages > 0 && (
                                  <span className="bg-[#c9a84c]/15 text-[#c9a84c] border border-[#c9a84c]/20 px-2 py-0.5 rounded-full text-[10px]">
                                    {c.unread_messages} new
                                  </span>
                                )}
                                {c.document_count > 0 && (
                                  <span className="text-[10px] text-white/25">{c.document_count} docs</span>
                                )}
                                <span className="bg-emerald-400/10 text-emerald-400 border border-emerald-400/20 px-2.5 py-1 rounded-full text-[10px]">
                                  Active
                                </span>
                                <button
                                  onClick={() => selectClient(c)}
                                  className="text-xs px-3 py-1.5 border border-white/10 rounded-lg text-white/40 hover:text-white/70 hover:border-white/20 transition-all">
                                  Message
                                </button>
                              </>
                            )}
                            {c.pending && (
                              <>
                                <span className="bg-yellow-400/10 text-yellow-400 border border-yellow-400/20 px-2.5 py-1 rounded-full text-[10px]">
                                  Invite sent
                                </span>
                                <button
                                  onClick={() => openInvite(c)}
                                  className="text-xs px-3 py-1.5 border border-[#c9a84c]/30 text-[#c9a84c] rounded-lg hover:bg-[#c9a84c]/8 transition-all">
                                  Resend
                                </button>
                              </>
                            )}
                            {!c.portal_access && !c.pending && (
                              <button
                                onClick={() => openInvite(c)}
                                className="text-xs px-4 py-1.5 bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] rounded-lg hover:bg-[#c9a84c]/25 transition-all">
                                Send invite
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── MESSAGES TAB ── */}
          {tab === 'messages' && (
            <div className="flex h-full overflow-hidden">
              {/* Thread list */}
              <div className="w-72 flex-shrink-0 border-r border-white/5 overflow-y-auto p-4">
                <div className="text-[10px] uppercase tracking-widest text-white/20 px-2 mb-3">Conversations</div>
                {clients.filter(c => c.portal_access && !c.pending).length === 0 ? (
                  <p className="text-xs text-white/25 px-2">No active portal clients yet.</p>
                ) : (
                  clients.filter(c => c.portal_access && !c.pending).map(c => (
                    <button key={c.id} onClick={() => selectClient(c)}
                      className={`w-full text-left rounded-xl p-3 mb-1 transition-all ${
                        activeClient?.id === c.id
                          ? 'bg-[#c9a84c]/10 border border-[#c9a84c]/20'
                          : 'hover:bg-white/4 border border-transparent'
                      }`}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm text-white/65 font-medium truncate">{c.full_name}</span>
                        {c.unread_messages > 0 && (
                          <span className="w-4 h-4 rounded-full bg-[#c9a84c] text-[#08080a] text-[9px] font-bold flex items-center justify-center flex-shrink-0">
                            {c.unread_messages}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-white/25 truncate">{c.portal_email}</div>
                    </button>
                  ))
                )}
              </div>

              {/* Chat window */}
              <div className="flex-1 flex flex-col overflow-hidden">
                {activeClient ? (
                  <>
                    <div className="px-6 py-4 border-b border-white/5 flex items-center gap-3 flex-shrink-0">
                      <div className="w-8 h-8 rounded-full bg-[#c9a84c]/10 text-[#c9a84c] flex items-center justify-center font-serif font-semibold text-sm">
                        {activeClient.full_name[0]}
                      </div>
                      <div>
                        <div className="text-sm font-medium text-white/70">{activeClient.full_name}</div>
                        <div className="text-[10px] text-white/30">{activeClient.portal_email}</div>
                      </div>
                    </div>

                    <div ref={msgRef} className="flex-1 overflow-y-auto p-6 space-y-3">
                      {msgLoading ? (
                        <div className="text-center text-white/25 text-sm py-8">Loading messages…</div>
                      ) : messages.length === 0 ? (
                        <div className="text-center text-white/20 text-sm py-16">No messages yet. Start the conversation.</div>
                      ) : (
                        messages.map(m => (
                          <div key={m.id} className={`flex ${m.sender === 'advocate' ? 'justify-end' : 'justify-start'}`}>
                            <div className={`max-w-sm px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                              m.sender === 'advocate'
                                ? 'bg-[#c9a84c] text-[#08080a]'
                                : 'bg-[#1a1a22] text-white/65 border border-white/5'
                            }`}>
                              {m.message}
                              <div className={`text-[9px] mt-1 ${m.sender === 'advocate' ? 'text-[#08080a]/50' : 'text-white/20'}`}>
                                {new Date(m.created_at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="px-6 py-4 border-t border-white/5 flex gap-3 flex-shrink-0">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && sendMessage()}
                        placeholder={`Message ${activeClient.full_name}…`}
                        className="flex-1 bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"
                      />
                      <button onClick={sendMessage} disabled={sending || !chatInput.trim()}
                        className="bg-[#c9a84c] text-[#08080a] font-semibold px-4 py-2.5 rounded-xl text-sm hover:opacity-85 disabled:opacity-40 transition-opacity">
                        Send
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-center">
                    <div>
                      <div className="text-4xl text-white/8 mb-3">💬</div>
                      <p className="text-sm text-white/25">Select a client to view messages</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── DOCUMENTS TAB ── */}
          {tab === 'documents' && (
            <div className="h-full overflow-y-auto px-8 py-6">
              <div className="max-w-4xl">
                <p className="text-sm text-white/30 mb-5">Documents uploaded by your clients through their portal</p>

                {docs.length === 0 ? (
                  <div className="text-center py-16 text-white/25 text-sm">
                    No client uploads yet.
                  </div>
                ) : (
                  <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
                    <div className="grid grid-cols-[1fr_140px_80px_100px_80px] gap-4 px-5 py-3 border-b border-white/5 text-[9px] uppercase tracking-widest text-white/20">
                      <span>Document</span><span>Client</span><span>Size</span><span>Uploaded</span><span></span>
                    </div>
                    {docs.map((doc, i) => {
                      const ext = doc.name.split('.').pop()?.toLowerCase() || ''
                      const isImg = ['jpg','jpeg','png','gif','webp'].includes(ext)
                      const isPdf = ext === 'pdf'
                      return (
                        <div key={doc.id} className={`grid grid-cols-[1fr_140px_80px_100px_80px] gap-4 px-5 py-4 items-center hover:bg-white/2 transition-colors ${i < docs.length - 1 ? 'border-b border-white/5' : ''}`}>
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`text-[10px] font-mono px-1.5 py-0.5 rounded flex-shrink-0 ${isPdf ? 'bg-red-400/15 text-red-400' : isImg ? 'bg-purple-400/15 text-purple-400' : 'bg-blue-400/15 text-blue-400'}`}>
                              {ext.toUpperCase() || 'FILE'}
                            </div>
                            <span className="text-sm text-white/60 truncate">{doc.name}</span>
                          </div>
                          <span className="text-xs text-white/35 truncate">{doc.client_name}</span>
                          <span className="text-xs text-white/25">{fileSize(doc.file_size)}</span>
                          <span className="text-xs text-white/25">
                            {new Date(doc.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}
                          </span>
                          <a
                            href={`${API}/portal/management/documents/${doc.id}/download`}
                            className="text-xs text-[#c9a84c] hover:text-[#e8c878] transition-colors">
                            Download
                          </a>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Invite modal */}
      {showInvite && inviteClient && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
          <div className="bg-[#111115] border border-white/10 rounded-xl p-6 w-full max-w-md">
            <h2 className="text-lg font-serif font-light mb-1">Invite to portal</h2>
            <p className="text-sm text-white/30 mb-4">
              Sending invite to <span className="text-white/55">{inviteClient.full_name}</span>
            </p>

            {inviteURL ? (
              <div>
                <p className="text-sm text-white/50 mb-3">Share this link with your client:</p>
                <div className="flex items-start gap-2 p-3 bg-white/5 rounded-lg border border-white/10">
                  <span className="flex-1 text-xs text-white/70 break-all font-mono">{inviteURL}</span>
                  <button
                    onClick={() => navigator.clipboard.writeText(inviteURL)}
                    className="text-[10px] text-[#c9a84c] border border-[#c9a84c]/30 px-2 py-1 rounded hover:bg-[#c9a84c]/10 flex-shrink-0">
                    Copy
                  </button>
                </div>
                <p className="text-[11px] text-white/25 mt-2">Expires in 72 hours. Client sets their own password.</p>
                <button onClick={() => setShowInvite(false)}
                  className="w-full mt-4 py-2 text-sm bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] rounded-lg hover:bg-[#c9a84c]/25 transition-all">
                  Done
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-white/40 mb-1">Client email</label>
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={e => setInviteEmail(e.target.value)}
                    placeholder="client@email.com"
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/20 focus:outline-none focus:border-[#c9a84c]/40"
                  />
                </div>
                {inviteError && <p className="text-xs text-red-400">{inviteError}</p>}
                <div className="flex gap-2">
                  <button onClick={() => setShowInvite(false)}
                    className="flex-1 py-2 text-sm border border-white/10 rounded-lg text-white/40 hover:text-white/70 transition-all">
                    Cancel
                  </button>
                  <button onClick={generateInvite} disabled={inviting || !inviteEmail}
                    className="flex-1 py-2 text-sm bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] rounded-lg hover:bg-[#c9a84c]/25 disabled:opacity-50 transition-all">
                    {inviting ? 'Generating…' : 'Generate invite link'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
