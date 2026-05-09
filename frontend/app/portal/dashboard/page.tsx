'use client'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

interface Matter  { id: string; title: string; matter_number: string; status: string; matter_type: string; description: string }
interface Invoice { id: string; invoice_number: string; total_amount: number; amount_paid: number; status: string; due_date: string }
interface Document { id: string; name: string; file_size: number; file_type: string; matter_title: string; uploaded_at: string; source: string }
interface Event   { id: string; title: string; event_date: string; event_type: string; court: string; matter_title: string }
interface Message { id: string; sender: string; message: string; created_at: string }
interface Me      { id: string; full_name: string; email: string }

const API = 'http://localhost:8080'
const fmt = (n: number) => `KES ${n.toLocaleString('en-KE')}`
const fileSize = (b: number) => b < 1024*1024 ? `${(b/1024).toFixed(1)} KB` : `${(b/1024/1024).toFixed(1)} MB`

const STATUS_COLOR: Record<string,string> = {
  active: 'text-emerald-400', closed: 'text-white/30', pending: 'text-yellow-400',
  paid: 'text-emerald-400', unpaid: 'text-red-400', partial: 'text-yellow-400', overdue: 'text-red-500',
}
const EVENT_COLOR: Record<string,string> = {
  hearing: 'bg-blue-400/10 text-blue-400', mention: 'bg-[#c9a84c]/10 text-[#c9a84c]',
  deadline: 'bg-red-400/10 text-red-400', meeting: 'bg-emerald-400/10 text-emerald-400',
}

export default function PortalDashboard() {
  const router = useRouter()
  const [tab, setTab]         = useState('overview')
  const [me, setMe]           = useState<Me|null>(null)
  const [matters, setMatters] = useState<Matter[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [docs, setDocs]       = useState<Document[]>([])
  const [events, setEvents]   = useState<Event[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [newMsg, setNewMsg]       = useState('')
  const [sending, setSending]     = useState(false)
  const [uploading, setUploading] = useState(false)
  const msgRef = useRef<HTMLDivElement>(null)

  const getToken = () => localStorage.getItem('portal_token') || ''

  const portalFetch = async (path: string) => {
    const res = await fetch(`${API}${path}`, { headers: { 'X-Portal-Token': getToken() } })
    if (res.status === 401) { router.push('/portal/login'); throw new Error('Unauthorized') }
    return res.json()
  }

  useEffect(() => {
    const token = getToken()
    if (!token) { router.push('/portal/login'); return }
    portalFetch('/portal/me').then(setMe)
    portalFetch('/portal/matters').then(d => setMatters(d.matters || []))
    portalFetch('/portal/invoices').then(d => setInvoices(d.invoices || []))
    portalFetch('/portal/documents').then(d => setDocs(d.documents || []))
    portalFetch('/portal/events').then(d => setEvents(d.events || []))
    portalFetch('/portal/messages').then(d => setMessages(d.messages || []))
  }, [])

  useEffect(() => {
    if (tab === 'messages') msgRef.current?.scrollTo(0, msgRef.current.scrollHeight)
  }, [tab, messages])

  const sendMessage = async () => {
    if (!newMsg.trim()) return
    setSending(true)
    await fetch(`${API}/portal/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Portal-Token': getToken() },
      body: JSON.stringify({ message: newMsg })
    })
    setMessages(m => [...m, { id: Date.now().toString(), sender: 'client', message: newMsg, created_at: new Date().toISOString() }])
    setNewMsg('')
    setSending(false)
  }

  const logout = () => {
    localStorage.removeItem('portal_token')
    localStorage.removeItem('portal_client_id')
    router.push('/portal/login')
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch(`${API}/portal/documents`, {
        method: 'POST',
        headers: { 'X-Portal-Token': getToken() },
        body: formData,
      })
      if (res.ok) {
        const updated = await portalFetch('/portal/documents')
        setDocs(updated.documents || [])
      }
    } catch { /* ignore */ }
    finally { setUploading(false); e.target.value = '' }
  }

  const totalBilled    = invoices.reduce((s, i) => s + i.total_amount, 0)
  const totalPaid      = invoices.reduce((s, i) => s + i.amount_paid, 0)
  const totalOutstanding = totalBilled - totalPaid

  const TABS = ['overview','matters','invoices','documents','hearings','messages']

  return (
    <div className="min-h-screen bg-[#08080a]">
      {/* Top nav */}
      <div className="border-b border-white/5 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="font-serif text-lg text-[#e8e8ec]">Jurion</div>
          <div className="text-white/15">|</div>
          <div className="text-sm text-white/35">Client Portal</div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-sm text-white/45">{me?.full_name}</div>
          <button onClick={logout} className="text-xs text-white/25 hover:text-white/55 transition-colors">Sign out</button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="border-b border-white/5 px-6 flex gap-1 overflow-x-auto">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-3 text-xs capitalize whitespace-nowrap border-b-2 transition-all
              ${tab === t ? 'border-[#c9a84c] text-[#c9a84c]' : 'border-transparent text-white/30 hover:text-white/55'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8">

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Welcome, {me?.full_name?.split(' ')[0]}</h1>
              <p className="text-white/25 text-sm mt-1">Here's a summary of your legal matters</p>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Active Matters',  value: matters.filter(m => m.status==='active').length, color: 'text-emerald-400' },
                { label: 'Total Billed',    value: fmt(totalBilled),    color: 'text-[#e8e8ec]' },
                { label: 'Amount Paid',     value: fmt(totalPaid),      color: 'text-emerald-400' },
                { label: 'Outstanding',     value: fmt(totalOutstanding), color: totalOutstanding > 0 ? 'text-yellow-400' : 'text-white/30' },
              ].map(s => (
                <div key={s.label} className="bg-[#0f0f14] border border-white/5 rounded-2xl px-5 py-4">
                  <div className="text-[10px] uppercase tracking-widest text-white/25 mb-2">{s.label}</div>
                  <div className={`text-lg font-semibold ${s.color}`}>{s.value}</div>
                </div>
              ))}
            </div>

            {/* Upcoming hearings */}
            {events.length > 0 && (
              <div className="bg-[#0f0f14] border border-white/5 rounded-2xl p-5">
                <div className="text-xs text-white/40 mb-4">Upcoming Court Dates</div>
                <div className="space-y-3">
                  {events.slice(0,3).map(e => (
                    <div key={e.id} className="flex items-center gap-3">
                      <span className={`text-[9px] px-2 py-0.5 rounded-full capitalize ${EVENT_COLOR[e.event_type] || 'bg-white/5 text-white/30'}`}>{e.event_type}</span>
                      <div className="flex-1 text-sm text-white/55">{e.title}</div>
                      <div className="text-xs text-white/25">{new Date(e.event_date).toLocaleDateString('en-KE',{day:'numeric',month:'short'})}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Unpaid invoices */}
            {invoices.filter(i => i.status !== 'paid').length > 0 && (
              <div className="bg-[#0f0f14] border border-yellow-400/10 rounded-2xl p-5">
                <div className="text-xs text-white/40 mb-4">Outstanding Invoices</div>
                <div className="space-y-3">
                  {invoices.filter(i => i.status !== 'paid').map(i => (
                    <div key={i.id} className="flex items-center justify-between">
                      <div>
                        <div className="text-sm text-white/55">{String(i.invoice_number)}</div>
                        <div className="text-[10px] text-white/25">Due {i.due_date ? new Date(String(i.due_date)).toLocaleDateString('en-KE',{day:'numeric',month:'short',year:'numeric'}) : '—'}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-medium text-yellow-400">{fmt(i.total_amount - i.amount_paid)}</div>
                        <div className="text-[10px] text-white/25">remaining</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* MATTERS */}
        {tab === 'matters' && (
          <div className="space-y-4">
            <h2 className="font-serif font-light text-xl text-[#e8e8ec]">Your Matters</h2>
            {matters.length === 0 ? <p className="text-white/25 text-sm">No matters found.</p> :
              matters.map(m => (
                <div key={m.id} className="bg-[#0f0f14] border border-white/5 rounded-2xl p-5">
                  <div className="flex items-start justify-between mb-2">
                    <div className="text-sm font-medium text-[#e8e8ec]">{m.title}</div>
                    <span className={`text-[10px] capitalize font-medium ${STATUS_COLOR[m.status] || 'text-white/30'}`}>{m.status}</span>
                  </div>
                  <div className="flex gap-3 text-[10px] text-white/25 mb-2">
                    <span>{m.matter_number}</span>
                    <span>·</span>
                    <span className="capitalize">{m.matter_type}</span>
                  </div>
                  {m.description && <p className="text-xs text-white/35 leading-relaxed">{m.description}</p>}
                </div>
              ))
            }
          </div>
        )}

        {/* INVOICES */}
        {tab === 'invoices' && (
          <div className="space-y-4">
            <h2 className="font-serif font-light text-xl text-[#e8e8ec]">Invoices</h2>
            {invoices.length === 0 ? <p className="text-white/25 text-sm">No invoices found.</p> :
              invoices.map(i => (
                <div key={i.id} className="bg-[#0f0f14] border border-white/5 rounded-2xl p-5 flex items-center justify-between">
                  <div>
                    <div className="text-sm text-white/65">{String(i.invoice_number)}</div>
                    <div className="text-[10px] text-white/25 mt-0.5">
                      Due {i.due_date ? new Date(String(i.due_date)).toLocaleDateString('en-KE',{day:'numeric',month:'short',year:'numeric'}) : '—'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-[#e8e8ec]">{fmt(i.total_amount)}</div>
                    <div className={`text-[10px] capitalize ${STATUS_COLOR[i.status] || 'text-white/30'}`}>{i.status}</div>
                    {i.amount_paid > 0 && i.amount_paid < i.total_amount && (
                      <div className="text-[9px] text-white/20">{fmt(i.amount_paid)} paid</div>
                    )}
                  </div>
                </div>
              ))
            }
          </div>
        )}

        {/* DOCUMENTS */}
        {tab === 'documents' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif font-light text-xl text-[#e8e8ec]">Documents</h2>
              <label className={`text-xs px-4 py-2 rounded-lg border border-[#c9a84c]/30 text-[#c9a84c] cursor-pointer hover:bg-[#c9a84c]/8 transition-all ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
                {uploading ? 'Uploading…' : '+ Upload document'}
                <input type="file" className="hidden" onChange={handleUpload} disabled={uploading} />
              </label>
            </div>

            {docs.length === 0 ? (
              <div className="border border-dashed border-white/10 rounded-2xl p-12 text-center">
                <p className="text-white/20 text-sm">No documents yet</p>
                <p className="text-white/15 text-xs mt-1">Your advocate will share documents here, and you can upload your own</p>
              </div>
            ) : (
              docs.map(d => (
                <div key={d.id} className="bg-[#0f0f14] border border-white/5 rounded-2xl p-4 flex items-center gap-4">
                  <div className="text-2xl">📄</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-white/65 truncate">{d.name}</span>
                      {d.source === 'client' ? (
                        <span className="text-[9px] bg-blue-400/10 text-blue-400 px-1.5 py-0.5 rounded flex-shrink-0">You uploaded</span>
                      ) : (
                        <span className="text-[9px] bg-[#c9a84c]/10 text-[#c9a84c] px-1.5 py-0.5 rounded flex-shrink-0">From advocate</span>
                      )}
                    </div>
                    <div className="text-[10px] text-white/25 mt-0.5">
                      {fileSize(d.file_size)} · {d.matter_title || 'General'} · {new Date(d.uploaded_at).toLocaleDateString('en-KE')}
                    </div>
                  </div>
                  <a href={`${API}/portal/documents/${d.id}/download`}
                    className="text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/35 hover:text-white/60 transition-all flex-shrink-0">
                    Download
                  </a>
                </div>
              ))
            )}
          </div>
        )}

        {/* HEARINGS */}
        {tab === 'hearings' && (
          <div className="space-y-4">
            <h2 className="font-serif font-light text-xl text-[#e8e8ec]">Upcoming Hearings</h2>
            {events.length === 0 ? <p className="text-white/25 text-sm">No upcoming court dates.</p> :
              events.map(e => (
                <div key={e.id} className="bg-[#0f0f14] border border-white/5 rounded-2xl p-5">
                  <div className="flex items-start justify-between mb-2">
                    <div className="text-sm text-[#e8e8ec]">{e.title}</div>
                    <span className={`text-[9px] px-2 py-0.5 rounded-full capitalize ${EVENT_COLOR[e.event_type] || 'bg-white/5 text-white/30'}`}>{e.event_type}</span>
                  </div>
                  <div className="flex gap-3 text-[10px] text-white/25">
                    <span>{new Date(e.event_date).toLocaleDateString('en-KE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span>
                    <span>·</span>
                    <span>{new Date(e.event_date).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})}</span>
                    {e.court && <><span>·</span><span className="text-[#c9a84c] font-mono">{e.court}</span></>}
                  </div>
                  {e.matter_title && <div className="text-[10px] text-white/20 mt-1">{e.matter_title}</div>}
                </div>
              ))
            }
          </div>
        )}

        {/* MESSAGES */}
        {tab === 'messages' && (
          <div className="space-y-4">
            <h2 className="font-serif font-light text-xl text-[#e8e8ec]">Messages</h2>
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden flex flex-col" style={{height:'500px'}}>
              <div ref={msgRef} className="flex-1 overflow-y-auto p-5 space-y-3">
                {messages.length === 0 && (
                  <div className="text-center py-16 text-white/20 text-sm">No messages yet. Send a message to your advocate.</div>
                )}
                {messages.map(m => (
                  <div key={m.id} className={`flex ${m.sender === 'client' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-xs px-4 py-2.5 rounded-2xl text-sm leading-relaxed
                      ${m.sender === 'client'
                        ? 'bg-[#c9a84c] text-[#08080a]'
                        : 'bg-[#1a1a22] text-white/65 border border-white/5'}`}>
                      {m.message}
                      <div className={`text-[9px] mt-1 ${m.sender==='client' ? 'text-[#08080a]/50' : 'text-white/20'}`}>
                        {new Date(m.created_at).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'})}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-white/5 p-4 flex gap-3">
                <input type="text" value={newMsg} onChange={e => setNewMsg(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && sendMessage()}
                  placeholder="Type a message..."
                  className="flex-1 bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors" />
                <button onClick={sendMessage} disabled={sending || !newMsg.trim()}
                  className="bg-[#c9a84c] text-[#08080a] px-4 py-2.5 rounded-xl text-sm font-semibold hover:opacity-85 disabled:opacity-40 transition-opacity">
                  Send
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
