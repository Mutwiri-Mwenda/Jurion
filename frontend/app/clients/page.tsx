'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import { clientsService } from '@/lib/services'
import api from '@/lib/api'
import type { Client } from '@/lib/types'

const COLORS = [
  'bg-blue-400/15 text-blue-400',
  'bg-purple-400/15 text-purple-400',
  'bg-emerald-400/15 text-emerald-400',
  'bg-[#c9a84c]/15 text-[#c9a84c]',
  'bg-indigo-400/15 text-indigo-400',
]
const getInitials = (name: string) => name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
const getColor    = (i: number)    => COLORS[i % COLORS.length]

export default function ClientsPage() {
  const router = useRouter()
  const [clients, setClients]   = useState<Client[]>([])
  const [loading, setLoading]   = useState(true)
  const [search, setSearch]     = useState('')
  const [view, setView]         = useState<'grid'|'list'>('grid')
  const [selected, setSelected] = useState<string | null>(null)
  const [showNew, setShowNew]   = useState(false)
  const [saving, setSaving]     = useState(false)
  const [showPortal, setShowPortal] = useState(false)
  const [portalEmail, setPortalEmail] = useState('')
  const [portalSaving, setPortalSaving] = useState(false)
  const [portalURL, setPortalURL] = useState('')
  const [portalMsg, setPortalMsg] = useState('')
  const [error, setError]       = useState('')
  const [newClient, setNewClient] = useState({
    full_name: '', email: '', phone: '', id_number: '', notes: ''
  })

  useEffect(() => {
    clientsService.list()
      .then(setClients)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const filtered = clients.filter(c =>
    c.full_name.toLowerCase().includes(search.toLowerCase()) ||
    (c.email   && c.email.toLowerCase().includes(search.toLowerCase())) ||
    (c.phone   && c.phone.includes(search)) ||
    (c.id_number && c.id_number.includes(search))
  )

  const inviteToPortal = async () => {
    if (!selected || !portalEmail) return
    setPortalSaving(true); setPortalMsg('')
    try {
      const res = await api.post(`/clients/${selected}/invite`, { email: portalEmail })
      setPortalURL(res.data.invite_url)
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      setPortalMsg(msg || 'Failed to generate invite link.')
    }
    finally { setPortalSaving(false) }
  }

  const handleCreate = async () => {
    if (!newClient.full_name || !newClient.id_number) return
    setSaving(true); setError('')
    try {
      await clientsService.create(newClient)
      setClients(await clientsService.list())
      setShowNew(false)
      setNewClient({ full_name: '', email: '', phone: '', id_number: '', notes: '' })
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create client')
    } finally { setSaving(false) }
  }

  const selectedClient = clients.find(c => c.id === selected)
  const inp = "bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors w-full"

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Clients" />
      <main className="flex-1 overflow-y-auto">

        <div className="flex items-center justify-between px-8 py-6 border-b border-white/5">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Practice</div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Clients</h1>
          </div>
          <button onClick={() => setShowNew(true)}
            className="bg-[#e8e8ec] text-[#08080a] font-semibold px-4 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
            + New client
          </button>
        </div>

        <div className="px-8 py-6">
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-6">
            {[
              { label: 'Total clients',  value: clients.length,                                                                          color: 'text-[#e8e8ec]' },
              { label: 'Active matters', value: clients.reduce((a, c) => a + (c.matter_count || 0), 0),                                  color: 'text-[#c9a84c]'  },
              { label: 'Outstanding',    value: `KES ${clients.reduce((a, c) => a + parseFloat(c.unpaid_amount || '0'), 0).toLocaleString()}`, color: 'text-red-400'    },
            ].map(s => (
              <div key={s.label} className="bg-[#0f0f14] border border-white/5 rounded-2xl px-5 py-4">
                <div className={`font-serif text-2xl font-light mb-1 ${loading ? 'animate-pulse text-white/10' : s.color}`}>
                  {loading ? '—' : s.value}
                </div>
                <div className="text-xs text-white/25">{s.label}</div>
              </div>
            ))}
          </div>

          {/* Search + view toggle */}
          <div className="flex items-center gap-3 mb-5">
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, email, phone or ID number..."
              className="bg-[#0f0f14] border border-white/5 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors flex-1 max-w-sm"
            />
            <div className="flex gap-1 bg-[#0f0f14] border border-white/5 rounded-xl p-1">
              {[['grid','▦'],['list','☰']].map(([v, icon]) => (
                <button key={v} onClick={() => setView(v as 'grid'|'list')}
                  className={`px-3 py-1.5 rounded-lg text-sm transition-all ${view === v ? 'bg-[#1a1a22] text-[#e8e8ec]' : 'text-white/25 hover:text-white/55'}`}>
                  {icon}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1,2,3].map(i => <div key={i} className="h-44 bg-[#0f0f14] border border-white/5 rounded-2xl animate-pulse" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="text-5xl text-white/8 mb-4">◎</div>
              <p className="text-white/25 text-sm mb-3">{search ? 'No clients match your search' : 'No clients yet'}</p>
              {!search && <button onClick={() => setShowNew(true)} className="text-xs text-[#c9a84c] hover:text-[#e8c878]">Add first client →</button>}
            </div>
          ) : view === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.map((c, idx) => (
                <div key={c.id} onClick={() => setSelected(selected === c.id ? null : c.id)}
                  className={`bg-[#0f0f14] border rounded-2xl p-5 cursor-pointer transition-all
                    ${selected === c.id ? 'border-[#c9a84c]/30 bg-[#c9a84c]/4' : 'border-white/5 hover:border-white/12'}`}>
                  <div className="flex items-center gap-3 mb-4">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center font-serif font-semibold text-base flex-shrink-0 ${getColor(idx)}`}>
                      {getInitials(c.full_name)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white/75 truncate">{c.full_name}</div>
                      <div className="text-xs text-white/30 truncate">ID: {c.id_number || '—'}</div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 text-xs mb-4">
                    {[
                      { label: 'Phone',       value: c.phone || '—',                                                                          cls: 'text-white/45'  },
                      { label: 'Matters',     value: `${c.matter_count || 0} matter${(c.matter_count||0) !== 1 ? 's' : ''}`,                  cls: 'text-[#c9a84c]' },
                      { label: 'Outstanding', value: `KES ${parseFloat(c.unpaid_amount||'0').toLocaleString()}`,                               cls: parseFloat(c.unpaid_amount||'0') > 0 ? 'text-red-400' : 'text-white/25' },
                    ].map(f => (
                      <div key={f.label} className="flex justify-between">
                        <span className="text-white/25">{f.label}</span>
                        <span className={f.cls}>{f.value}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 pt-3 border-t border-white/5">
                    <button
                      onClick={e => { e.stopPropagation(); router.push(`/matters?client_id=${c.id}&client_name=${encodeURIComponent(c.full_name)}`) }}
                      className="flex-1 text-center text-xs text-white/30 border border-white/8 py-1.5 rounded-lg hover:text-white/55 hover:border-white/15 transition-all">
                      Matters ({c.matter_count || 0})
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); router.push(`/invoices?client_id=${c.id}&id_number=${c.id_number}`) }}
                      className="flex-1 text-center text-xs text-[#c9a84c] border border-[#c9a84c]/20 py-1.5 rounded-lg hover:bg-[#c9a84c]/8 transition-all">
                      Invoice
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
              <div className="grid grid-cols-[1fr_120px_140px_80px_100px] gap-4 px-5 py-3 border-b border-white/5 text-[9px] uppercase tracking-widest text-white/20">
                <span>Client</span><span>ID Number</span><span>Phone</span><span>Matters</span><span>Outstanding</span>
              </div>
              {filtered.map((c, idx) => (
                <div key={c.id} onClick={() => setSelected(selected === c.id ? null : c.id)}
                  className={`grid grid-cols-[1fr_120px_140px_80px_100px] gap-4 px-5 py-3.5 items-center cursor-pointer transition-colors
                    ${selected === c.id ? 'bg-[#c9a84c]/5' : 'hover:bg-white/2'} border-b border-white/5 last:border-0`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold flex-shrink-0 ${getColor(idx)}`}>
                      {getInitials(c.full_name)}
                    </div>
                    <div>
                      <div className="text-sm text-white/65">{c.full_name}</div>
                      <div className="text-[10px] text-white/25">{c.email || '—'}</div>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-white/40">{c.id_number || '—'}</span>
                  <span className="text-sm text-white/40">{c.phone || '—'}</span>
                  <button onClick={e => { e.stopPropagation(); router.push(`/matters?client_id=${c.id}&client_name=${encodeURIComponent(c.full_name)}`) }}
                    className="text-xs text-[#c9a84c] hover:underline text-left">
                    {c.matter_count || 0} →
                  </button>
                  <span className={`text-sm ${parseFloat(c.unpaid_amount||'0') > 0 ? 'text-red-400' : 'text-white/30'}`}>
                    KES {parseFloat(c.unpaid_amount||'0').toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Detail panel */}
          {selectedClient && (
            <div className="mt-4 bg-[#0f0f14] border border-[#c9a84c]/20 rounded-2xl p-6">
              <div className="flex items-start gap-4 mb-5">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center font-serif font-semibold text-xl flex-shrink-0 ${getColor(clients.indexOf(selectedClient))}`}>
                  {getInitials(selectedClient.full_name)}
                </div>
                <div>
                  <h3 className="font-serif font-light text-xl text-[#e8e8ec]">{selectedClient.full_name}</h3>
                  <p className="text-sm text-white/30">{selectedClient.email || '—'} · {selectedClient.phone || '—'}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
                {[
                  { label: 'National ID',    value: selectedClient.id_number || '—' },
                  { label: 'Active Matters', value: selectedClient.matter_count || 0 },
                  { label: 'Outstanding',    value: `KES ${parseFloat(selectedClient.unpaid_amount||'0').toLocaleString()}` },
                  { label: 'Client Since',   value: new Date(selectedClient.created_at).toLocaleDateString() },
                ].map(f => (
                  <div key={f.label}>
                    <div className="text-[9px] uppercase tracking-widest text-white/20 mb-1">{f.label}</div>
                    <div className="text-sm text-white/55">{String(f.value)}</div>
                  </div>
                ))}
              </div>
              <div className="flex gap-3">
                <button onClick={() => router.push(`/matters?client_id=${selectedClient.id}&client_name=${encodeURIComponent(selectedClient.full_name)}`)}
                  className="text-xs text-[#c9a84c] border border-[#c9a84c]/20 px-4 py-2 rounded-lg hover:bg-[#c9a84c]/8 transition-all">
                  View matters →
                </button>
                <button onClick={() => router.push(`/invoices?client_id=${selectedClient.id}&id_number=${selectedClient.id_number}`)}
                  className="text-xs text-white/35 border border-white/8 px-4 py-2 rounded-lg hover:border-white/15 hover:text-white/55 transition-all">
                  Create invoice
                </button>
                <button onClick={() => { setShowPortal(true); setPortalEmail(selectedClient.email||''); setPortalURL(''); setPortalMsg('') }}
                  className="text-xs text-emerald-400 border border-emerald-400/20 px-4 py-2 rounded-lg hover:bg-emerald-400/8 transition-all">
                  {selectedClient.portal_access ? '✓ Portal active' : 'Invite to portal'}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Portal invite modal */}
      {showPortal && selectedClient && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-md">
            <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-2">Invite to portal</h2>
            <p className="text-white/30 text-sm mb-6">
              Generate an invite link for <span className="text-white/55">{selectedClient.full_name}</span>
            </p>
            <div className="flex flex-col gap-4">
              {portalURL ? (
                <>
                  <p className="text-sm text-white/50">Share this link with your client:</p>
                  <div className="flex items-start gap-2 p-3 bg-white/5 rounded-xl border border-white/10">
                    <span className="flex-1 text-xs text-white/70 break-all font-mono leading-relaxed">{portalURL}</span>
                    <button
                      onClick={() => navigator.clipboard.writeText(portalURL)}
                      className="text-[10px] text-[#c9a84c] border border-[#c9a84c]/30 px-2 py-1 rounded hover:bg-[#c9a84c]/10 flex-shrink-0 transition-all">
                      Copy
                    </button>
                  </div>
                  <p className="text-[11px] text-white/25">Expires in 72 hours. The client sets their own password.</p>
                  <div className="flex gap-3 mt-1">
                    <button onClick={() => { setPortalURL(''); setPortalEmail('') }}
                      className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">
                      New invite
                    </button>
                    <button onClick={() => { setShowPortal(false); setPortalURL(''); setPortalEmail('') }}
                      className="flex-1 bg-[#c9a84c]/15 border border-[#c9a84c]/30 text-[#c9a84c] py-2.5 rounded-xl text-sm hover:bg-[#c9a84c]/25 transition-all">
                      Done
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Client email</label>
                    <input type="email" value={portalEmail} onChange={e => setPortalEmail(e.target.value)}
                      placeholder="client@email.com"
                      className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors" />
                  </div>
                  {portalMsg && (
                    <p className="text-xs text-red-400">{portalMsg}</p>
                  )}
                  <div className="flex gap-3 mt-1">
                    <button onClick={() => { setShowPortal(false); setPortalEmail(''); setPortalMsg('') }}
                      className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">
                      Cancel
                    </button>
                    <button onClick={inviteToPortal} disabled={portalSaving || !portalEmail}
                      className="flex-1 bg-emerald-500/80 text-white font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 disabled:opacity-40 transition-opacity">
                      {portalSaving ? 'Generating…' : 'Generate invite link'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* New client modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-md">
            <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-6">New Client</h2>
            {error && <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl mb-4">{error}</div>}
            <div className="flex flex-col gap-4">
              {[
                { label: 'Full name *',        key: 'full_name',  type: 'text',  ph: 'Client full name'       },
                { label: 'National ID *',      key: 'id_number',  type: 'text',  ph: 'National ID or Passport' },
                { label: 'Phone',              key: 'phone',      type: 'tel',   ph: '07XX XXX XXX'            },
                { label: 'Email',              key: 'email',      type: 'email', ph: 'client@email.com'        },
              ].map(f => (
                <div key={f.key} className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">{f.label}</label>
                  <input type={f.type} placeholder={f.ph}
                    value={(newClient as any)[f.key]}
                    onChange={e => setNewClient({...newClient, [f.key]: e.target.value})}
                    className={inp} />
                </div>
              ))}
              <div className="flex gap-3 mt-1">
                <button onClick={() => { setShowNew(false); setError('') }}
                  className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">Cancel</button>
                <button onClick={handleCreate} disabled={!newClient.full_name || !newClient.id_number || saving}
                  className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity disabled:opacity-40">
                  {saving ? 'Saving...' : 'Add client'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
