'use client'
import { useState, useEffect, useCallback, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'
import { mattersService, clientsService } from '@/lib/services'
import type { Matter, Client } from '@/lib/types'

const STATUS_STYLES: Record<string, string> = {
  active:   'bg-emerald-400/10 text-emerald-400 border border-emerald-400/20',
  intake:   'bg-blue-400/10 text-blue-400 border border-blue-400/20',
  hearing:  'bg-purple-400/10 text-purple-400 border border-purple-400/20',
  pending:  'bg-yellow-400/10 text-yellow-400 border border-yellow-400/20',
  closed:   'bg-white/5 text-white/30 border border-white/10',
  archived: 'bg-white/5 text-white/20 border border-white/8',
}

const COURTS      = ['KESC','KECA','KEHC','KEELRC','KEELC','KEMC']
const MATTER_TYPES = ['litigation','conveyancing','employment','family','criminal','constitutional','commercial','land','probate','advisory']

function MattersPageInner() {
  const [matters, setMatters]   = useState<Matter[]>([])
  const [clients, setClients]   = useState<Client[]>([])
  const [loading, setLoading]   = useState(true)
  const searchParams   = useSearchParams()
  const clientIdFilter   = searchParams?.get('client_id') || ''
  const clientNameFilter = searchParams?.get('client_name') || ''
  const [search, setSearch]     = useState('')
  const [filter, setFilter]     = useState('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [showNew, setShowNew]   = useState(false)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState('')
  const [form, setForm]         = useState({
    title: '', client_id: '', court: 'KEHC',
    matter_type: 'litigation', description: '', case_number: '', opposing_party: '',
  })

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  useEffect(() => {
    setLoading(true)
    Promise.all([
      mattersService.list(undefined, clientIdFilter || undefined),
      clientsService.list(),
    ]).then(([m, c]) => {
      setMatters(m)
      setClients(c)
    }).catch(console.error)
      .finally(() => setLoading(false))
  }, [clientIdFilter])

  const filtered = matters.filter(m => {
    const q = search.toLowerCase()
    const matchQ = m.title.toLowerCase().includes(q) ||
      (m.client_name && String(m.client_name).toLowerCase().includes(q)) ||
      (m.case_number && String(m.case_number).toLowerCase().includes(q))
    const matchF = filter === 'all' || m.status === filter
    return matchQ && matchF
  })

  const handleCreate = async () => {
    if (!form.title || !form.client_id || !form.case_number || !form.opposing_party) return
    setSaving(true); setError('')
    try {
      const res = await mattersService.create({...form, opposing_party: form.opposing_party})
      const updated = await mattersService.list()
      setMatters(updated)
      setShowNew(false)
      setForm({ title: '', client_id: '', court: 'KEHC', matter_type: 'litigation', description: '', case_number: '', opposing_party: '' })
      if (res?.id) {
        setSelected(res.id)
        if (form.opposing_party) {
          await api.post(`/matters/${res.id}/parties`, { full_name: form.opposing_party, role: 'defendant' })
        }
      }
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create matter')
    } finally { setSaving(false) }
  }

  const handleStatusChange = async (id: string, status: string) => {
    await mattersService.update(id, { status })
    const updated = await mattersService.list(undefined, clientIdFilter || undefined)
    setMatters(updated)
  }

  const [parties, setParties]           = useState<{ id: string; full_name: string; role: string; id_number: string | null; phone: string | null }[]>([])
  const [showAddParty, setShowAddParty] = useState(false)
  const [partySaving, setPartySaving]   = useState(false)
  const [partyForm, setPartyForm]       = useState({ full_name: '', role: 'defendant', id_number: '', phone: '', email: '' })

  useEffect(() => {
    if (!selected) { setParties([]); return }
    mattersService.listParties(selected).then(setParties).catch(() => setParties([]))
  }, [selected])

  const addParty = async () => {
    if (!selected || !partyForm.full_name) return
    setPartySaving(true)
    try {
      await mattersService.addParty(selected, partyForm)
      setParties(await mattersService.listParties(selected))
      setShowAddParty(false)
      setPartyForm({ full_name: '', role: 'defendant', id_number: '', phone: '', email: '' })
    } finally { setPartySaving(false) }
  }

  const removeParty = async (partyId: string) => {
    if (!selected) return
    await mattersService.removeParty(selected, partyId)
    setParties(await mattersService.listParties(selected))
  }

  const inp = "bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors w-full"
  const selectedMatter = matters.find(m => m.id === selected)

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Matters" />
      <main className="flex-1 overflow-y-auto">

        {/* Header */}
        {clientNameFilter && (
          <div className="px-8 pt-4">
            <div className="bg-[#c9a84c]/8 border border-[#c9a84c]/20 rounded-xl px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm text-[#c9a84c]">Showing matters for <strong>{clientNameFilter}</strong></span>
              <a href="/matters" className="text-xs text-white/30 hover:text-white/55 transition-colors">Clear filter ×</a>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between px-8 py-6 border-b border-white/5">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Practice</div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Matters</h1>
          </div>
          <button onClick={() => setShowNew(true)}
            className="bg-[#e8e8ec] text-[#08080a] font-semibold px-4 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
            + New matter
          </button>
        </div>

        <div className="px-8 py-6 max-w-6xl">

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-6">
            {(['active','pending','closed'] as const).map(s => {
              const count = matters.filter(m => m.status === s).length
              const styles = {
                active:  'text-emerald-400 bg-emerald-400/8 border-emerald-400/15',
                pending: 'text-yellow-400 bg-yellow-400/8 border-yellow-400/15',
                closed:  'text-white/30 bg-white/4 border-white/8',
              }
              return (
                <div key={s} className={`border rounded-2xl px-5 py-4 ${styles[s]}`}>
                  <div className={`font-serif text-3xl font-light mb-1 ${loading ? 'animate-pulse text-white/10' : ''}`}>
                    {loading ? '—' : count}
                  </div>
                  <div className="text-xs text-white/25 capitalize">{s} matters</div>
                </div>
              )
            })}
          </div>

          {/* Filters */}
          <div className="flex gap-3 mb-5 flex-wrap">
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search matters, clients..."
              className="bg-[#0f0f14] border border-white/5 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors flex-1 max-w-xs"
            />
            <div className="flex gap-1 bg-[#0f0f14] border border-white/5 rounded-xl p-1">
              {['all','active','pending','closed'].map(f => (
                <button key={f} onClick={() => setFilter(f)}
                  className={`px-4 py-1.5 rounded-lg text-xs capitalize transition-all ${filter === f ? 'bg-[#1a1a22] text-[#e8e8ec]' : 'text-white/25 hover:text-white/55'}`}>
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          {loading ? (
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
              {[1,2,3].map(i => (
                <div key={i} className="px-5 py-4 border-b border-white/5 flex gap-4">
                  <div className="w-20 h-4 bg-white/5 rounded animate-pulse" />
                  <div className="flex-1 h-4 bg-white/5 rounded animate-pulse" />
                  <div className="w-24 h-4 bg-white/5 rounded animate-pulse" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="text-5xl text-white/8 mb-4">⊟</div>
              <p className="text-white/25 text-sm mb-3">
                {search ? 'No matters match your search' : 'No matters yet'}
              </p>
              {!search && (
                <button onClick={() => setShowNew(true)}
                  className="text-xs text-[#c9a84c] hover:text-[#e8c878] transition-colors">
                  Open first matter →
                </button>
              )}
            </div>
          ) : (
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
              <div className="grid grid-cols-[1fr_150px_150px_90px_110px_44px] gap-4 px-5 py-3 border-b border-white/5 text-[9px] uppercase tracking-widest text-white/20">
                <span>Matter</span><span>Client</span><span>Defendant</span><span>Court</span><span>Status</span><span></span>
              </div>
              {filtered.map((m, i) => (
                <div key={m.id}
                  onClick={() => setSelected(selected === m.id ? null : m.id)}
                  className={`grid grid-cols-[1fr_150px_150px_90px_110px_44px] gap-4 px-5 py-4 items-center cursor-pointer transition-colors
                    ${selected === m.id ? 'bg-[#c9a84c]/5' : 'hover:bg-white/2'}
                    ${i < filtered.length - 1 ? 'border-b border-white/5' : ''}`}
                >
                  <div>
                    <div className="text-sm text-white/65 truncate">{m.title}</div>
                    <div className="text-[10px] text-white/25 mt-0.5 capitalize">
                      {m.matter_type || 'General'} · {new Date(m.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <span className="text-sm text-white/40 truncate">
                    {m.client_name ? String(m.client_name) : <span className="text-white/20 italic">No client</span>}
                  </span>
                  <span className="text-sm text-white/30 truncate">
                    {m.opposing_party ? String(m.opposing_party) : <span className="italic text-white/15">—</span>}
                  </span>
                  <span className="text-xs font-mono text-white/30">{m.court || '—'}</span>
                  <span className={`text-[10px] px-2.5 py-1 rounded-full capitalize w-fit ${STATUS_STYLES[m.status] || STATUS_STYLES.active}`}>
                    {m.status}
                  </span>
                  <button onClick={e => e.stopPropagation()}
                    className="text-white/20 hover:text-white/55 text-base transition-colors">···</button>
                </div>
              ))}
            </div>
          )}

          {/* Detail panel */}
          {selectedMatter && (
            <div className="mt-4 bg-[#0f0f14] border border-[#c9a84c]/20 rounded-2xl p-6">
              <div className="flex items-start justify-between mb-5">
                <h3 className="font-serif font-light text-xl text-[#e8e8ec] flex-1 pr-4">{selectedMatter.title}</h3>
                <span className={`text-[10px] px-2.5 py-1 rounded-full capitalize flex-shrink-0 ${STATUS_STYLES[selectedMatter.status] || STATUS_STYLES.active}`}>
                  {selectedMatter.status}
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
                {[
                  { label: 'Client',       value: selectedMatter.client_name ? String(selectedMatter.client_name) : 'No client' },
                  { label: 'Court',        value: selectedMatter.court || '—' },
                  { label: 'Type',         value: selectedMatter.matter_type || '—' },
                  { label: 'Opened',       value: new Date(selectedMatter.created_at).toLocaleDateString() },
                  { label: 'Next Hearing', value: selectedMatter.next_hearing ? String(selectedMatter.next_hearing) : '—' },
                  { label: 'Case Number',  value: selectedMatter.case_number ? String(selectedMatter.case_number) : '—' },
                  { label: 'Priority',     value: selectedMatter.priority ? String(selectedMatter.priority) : '—' },
                  { label: 'Legal Aid',    value: selectedMatter.is_legal_aid ? 'Yes' : 'No' },
                ].map(f => (
                  <div key={f.label}>
                    <div className="text-[9px] uppercase tracking-widest text-white/20 mb-1">{f.label}</div>
                    <div className="text-sm text-white/55 capitalize">{f.value}</div>
                  </div>
                ))}
              </div>
              {selectedMatter.description && (
                <p className="text-sm text-white/35 mb-5 leading-relaxed">{String(selectedMatter.description)}</p>
              )}
              <div className="flex gap-3 flex-wrap">
                <Link href="/research"
                  className="text-xs text-[#c9a84c] border border-[#c9a84c]/20 px-4 py-2 rounded-lg hover:bg-[#c9a84c]/8 transition-all">
                  Research this matter →
                </Link>
                <Link href="/invoices"
                  className="text-xs text-white/35 border border-white/8 px-4 py-2 rounded-lg hover:border-white/15 hover:text-white/55 transition-all">
                  Create invoice
                </Link>
                <div className="ml-auto flex gap-2">
                  {['active','pending','closed'].map(s => (
                    <button key={s} onClick={() => handleStatusChange(selectedMatter.id, s)}
                      disabled={selectedMatter.status === s}
                      className={`text-xs px-4 py-2 rounded-lg border capitalize transition-all
                        ${selectedMatter.status === s
                          ? 'border-[#c9a84c]/30 text-[#c9a84c] bg-[#c9a84c]/8 cursor-default'
                          : 'border-white/8 text-white/35 hover:border-white/20 hover:text-white/55'}`}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Parties */}
              <div className="mt-5 pt-5 border-t border-white/5">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-[10px] uppercase tracking-widest text-white/25">Parties ({parties.length})</div>
                  <button onClick={() => setShowAddParty(true)}
                    className="text-[10px] text-[#c9a84c] border border-[#c9a84c]/20 px-3 py-1 rounded-lg hover:bg-[#c9a84c]/8 transition-all">
                    + Add party
                  </button>
                </div>
                {parties.length === 0 ? (
                  <p className="text-xs text-white/20">No parties added yet.</p>
                ) : (
                  <div className="space-y-2">
                    {parties.map(p => (
                      <div key={p.id} className="flex items-center gap-3 bg-[#14141a] rounded-xl px-4 py-2.5 group">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm text-white/65">{p.full_name}</span>
                            <span className="text-[9px] px-2 py-0.5 rounded-full bg-white/5 text-white/30 capitalize">{p.role}</span>
                          </div>
                          {(p.id_number || p.phone) && (
                            <div className="text-[10px] text-white/25 mt-0.5">
                              {p.id_number && `ID: ${p.id_number}`}{p.id_number && p.phone && ' · '}{p.phone}
                            </div>
                          )}
                        </div>
                        <button onClick={() => removeParty(p.id)}
                          className="text-red-400/0 group-hover:text-red-400/40 hover:!text-red-400 text-sm transition-all">×</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Add party modal */}
      {showAddParty && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-md">
            <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-6">Add Party</h2>
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Full Name *</label>
                <input type="text" value={partyForm.full_name} onChange={e => setPartyForm(f=>({...f,full_name:e.target.value}))}
                  placeholder="e.g. John Kamau Mwangi" autoFocus
                  className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors" />
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Role *</label>
                <select value={partyForm.role} onChange={e => setPartyForm(f=>({...f,role:e.target.value}))}
                  className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] outline-none focus:border-[#c9a84c]/40 transition-colors">
                  {['defendant','plaintiff','respondent','appellant','applicant','petitioner','claimant','interested_party'].map(r => (
                    <option key={r} value={r} className="capitalize">{r.replace('_',' ')}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">ID Number</label>
                  <input type="text" value={partyForm.id_number} onChange={e => setPartyForm(f=>({...f,id_number:e.target.value}))}
                    placeholder="National ID"
                    className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors" />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Phone</label>
                  <input type="text" value={partyForm.phone} onChange={e => setPartyForm(f=>({...f,phone:e.target.value}))}
                    placeholder="07XX XXX XXX"
                    className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors" />
                </div>
              </div>
              <div>
                <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Email</label>
                <input type="email" value={partyForm.email} onChange={e => setPartyForm(f=>({...f,email:e.target.value}))}
                  placeholder="party@email.com"
                  className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors" />
              </div>
              <div className="flex gap-3 mt-1">
                <button onClick={() => setShowAddParty(false)}
                  className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">Cancel</button>
                <button onClick={addParty} disabled={partySaving || !partyForm.full_name}
                  className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 disabled:opacity-40 transition-opacity">
                  {partySaving ? 'Adding...' : 'Add party'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New matter modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-md">
            <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-6">New Matter</h2>

            {error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl mb-4">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-4">

              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Case / File Reference *</label>
                <input type="text" value={form.case_number} onChange={e => set('case_number', e.target.value)}
                  placeholder="e.g. KEHC/E012/2024 or Civil Case 45 of 2023" className={inp} autoFocus />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Client *</label>
                <select value={form.client_id} onChange={e => set('client_id', e.target.value)} className={inp}>
                  <option value="">— Select client —</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.id}>{c.full_name}</option>
                  ))}
                </select>
                {clients.length === 0 && (
                  <p className="text-[10px] text-white/20">
                    No clients yet.{' '}
                    <button onClick={() => { setShowNew(false) }}
                      className="text-[#c9a84c] hover:text-[#e8c878] transition-colors">
                      Add a client first →
                    </button>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Defendant / Respondent Name *</label>
                <input type="text" value={form.opposing_party} onChange={e => set('opposing_party', e.target.value)}
                  placeholder="e.g. Equity Bank Kenya Ltd" className={inp} />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Matter Title *</label>
                <input type="text" value={form.title} onChange={e => set('title', e.target.value)}
                  placeholder="e.g. Kamau v Equity Bank" className={inp} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Court</label>
                  <select value={form.court} onChange={e => set('court', e.target.value)} className={inp}>
                    {COURTS.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Type</label>
                  <select value={form.matter_type} onChange={e => set('matter_type', e.target.value)} className={inp}>
                    {MATTER_TYPES.map(t => (
                      <option key={t} value={t} className="capitalize">{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">
                  Description <span className="normal-case text-white/20">(optional)</span>
                </label>
                <textarea value={form.description} onChange={e => set('description', e.target.value)}
                  placeholder="Brief description of the matter..." rows={2}
                  className={`${inp} resize-none`} />
              </div>

              <div className="flex gap-3 mt-1">
                <button onClick={() => { setShowNew(false); setError('') }}
                  className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">
                  Cancel
                </button>
                <button onClick={handleCreate} disabled={!form.title || !form.client_id || !form.case_number || !form.opposing_party || saving}
                  className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity disabled:opacity-40">
                  {saving ? 'Creating...' : 'Create matter'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function MattersPage() {
  return (
    <Suspense>
      <MattersPageInner />
    </Suspense>
  )
}
