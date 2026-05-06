'use client'
import { useState, useEffect, useCallback } from 'react'
import Sidebar from '@/components/Sidebar'
import { invoicesService, clientsService } from '@/lib/services'
import type { Invoice, Client } from '@/lib/types'

const STATUS_STYLES: Record<string, string> = {
  draft:     'bg-white/5 text-white/30 border-white/10',
  sent:      'bg-blue-400/10 text-blue-400 border-blue-400/20',
  viewed:    'bg-indigo-400/10 text-indigo-400 border-indigo-400/20',
  partial:   'bg-yellow-400/10 text-yellow-400 border-yellow-400/20',
  paid:      'bg-emerald-400/10 text-emerald-400 border-emerald-400/20',
  overdue:   'bg-red-400/10 text-red-400 border-red-400/20',
  cancelled: 'bg-white/5 text-white/20 border-white/8',
}

const STATUSES = ['draft','sent','viewed','partial','paid','overdue','cancelled']

interface LineItem { description: string; amount: number }

export default function InvoicesPage() {
  const [invoices, setInvoices]     = useState<Invoice[]>([])
  const [loading, setLoading]       = useState(true)
  const [filter, setFilter]         = useState('all')
  const [selected, setSelected]     = useState<string | null>(null)
  const [detail, setDetail]         = useState<any>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)

  // New invoice
  const [showNew, setShowNew]       = useState(false)
  const [saving, setSaving]         = useState(false)
  const [error, setError]           = useState('')
  const [idInput, setIdInput]       = useState('')
  const [lookupResult, setLookupResult] = useState<any>(null)
  const [lookupError, setLookupError]   = useState('')
  const [lookingUp, setLookingUp]       = useState(false)
  const [selectedMatterID, setSelectedMatterID] = useState('')
  const [dueDate, setDueDate]       = useState('')
  const [notes, setNotes]           = useState('')
  const [items, setItems]           = useState<LineItem[]>([{ description: '', amount: 0 }])

  // Pay modal
  const [showPay, setShowPay]       = useState(false)
  const [payAmount, setPayAmount]   = useState('')
  const [payRef, setPayRef]         = useState('')
  const [paying, setPaying]         = useState(false)

  // Draft discard prompt
  const [showDiscard, setShowDiscard] = useState(false)

  const hasFormData = idInput || lookupResult || items.some(i => i.description || i.amount > 0)

  const loadInvoices = useCallback(async () => {
    const f = filter === 'all' ? undefined : filter
    invoicesService.list(f).then(setInvoices).catch(console.error)
  }, [filter])

  useEffect(() => {
    invoicesService.list()
      .then(setInvoices)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { if (!loading) loadInvoices() }, [filter])

  useEffect(() => {
    if (!selected) { setDetail(null); return }
    setLoadingDetail(true)
    invoicesService.get(selected)
      .then(setDetail)
      .catch(console.error)
      .finally(() => setLoadingDetail(false))
  }, [selected])

  const handleLookup = async () => {
    if (!idInput.trim()) return
    setLookingUp(true); setLookupError(''); setLookupResult(null)
    try {
      const res = await clientsService.lookup(idInput.trim())
      setLookupResult(res)
      if (res.matters?.length === 1) setSelectedMatterID(res.matters[0].id)
    } catch (err: any) {
      setLookupError(err.response?.status === 404 ? 'No client found with this ID number' : 'Lookup failed')
    } finally { setLookingUp(false) }
  }

  const subtotal = items.reduce((s, i) => s + (i.amount || 0), 0)

  const handleCreate = async (asDraft = false) => {
    if (!lookupResult?.client?.id) return
    setSaving(true); setError('')
    try {
      await invoicesService.create({
        client_id: lookupResult.client.id,
        matter_id: selectedMatterID || undefined,
        due_date:  dueDate || undefined,
        notes:     notes   || undefined,
        status:    asDraft ? 'draft' : 'draft',
        items:     items.filter(i => i.description).map(i => ({
          description: i.description,
          amount:      i.amount,
        }))
      })
      await loadInvoices()
      setShowNew(false)
      setShowDiscard(false)
      resetForm()
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to create invoice')
    } finally { setSaving(false) }
  }

  const handleCancelClick = () => {
    if (hasFormData) { setShowDiscard(true) }
    else { setShowNew(false); resetForm() }
  }

  const resetForm = () => {
    setIdInput(''); setLookupResult(null); setLookupError('')
    setSelectedMatterID(''); setDueDate(''); setNotes('')
    setItems([{ description: '', amount: 0 }])
    setError('')
  }

  const handlePay = async () => {
    if (!selected || !payAmount) return
    setPaying(true)
    try {
      await invoicesService.markPaid(selected, parseFloat(payAmount), payRef || undefined)
      const d = await invoicesService.get(selected)
      setDetail(d)
      await loadInvoices()
      setShowPay(false); setPayAmount(''); setPayRef('')
    } catch (err) { console.error(err) }
    finally { setPaying(false) }
  }

  const handleStatusChange = async (id: string, status: string) => {
    await invoicesService.updateStatus(id, status)
    const d = await invoicesService.get(id)
    setDetail(d)
    await loadInvoices()
  }

  const updateItem = (idx: number, field: keyof LineItem, value: string | number) => {
    setItems(items.map((item, i) => i === idx ? { ...item, [field]: value } : item))
  }

  const filteredInvoices = invoices.filter(inv => filter === 'all' || inv.status === filter)

  const totalOutstanding = invoices
    .filter(i => !['paid','cancelled'].includes(i.status))
    .reduce((s, i) => s + parseFloat(i.total_amount) - parseFloat(i.amount_paid), 0)
  const totalPaid = invoices
    .filter(i => i.status === 'paid')
    .reduce((s, i) => s + parseFloat(i.total_amount), 0)

  const inp = "bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors w-full"

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Invoices" />
      <main className="flex-1 overflow-y-auto">

        <div className="flex items-center justify-between px-8 py-6 border-b border-white/5">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Practice</div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Invoices</h1>
          </div>
          <button onClick={() => setShowNew(true)}
            className="bg-[#e8e8ec] text-[#08080a] font-semibold px-4 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
            + New invoice
          </button>
        </div>

        <div className="px-8 py-6 max-w-6xl">

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mb-6">
            {[
              { label: 'Total invoices',  value: invoices.length,                            color: 'text-[#e8e8ec]'   },
              { label: 'Outstanding',     value: `KES ${totalOutstanding.toLocaleString()}`, color: 'text-red-400'     },
              { label: 'Total collected', value: `KES ${totalPaid.toLocaleString()}`,         color: 'text-emerald-400' },
            ].map(s => (
              <div key={s.label} className="bg-[#0f0f14] border border-white/5 rounded-2xl px-5 py-4">
                <div className={`font-serif text-2xl font-light mb-1 ${loading ? 'animate-pulse text-white/10' : s.color}`}>
                  {loading ? '—' : s.value}
                </div>
                <div className="text-xs text-white/25">{s.label}</div>
              </div>
            ))}
          </div>

          {/* Status filter tabs */}
          <div className="flex gap-1 bg-[#0f0f14] border border-white/5 rounded-xl p-1 mb-5 flex-wrap w-fit">
            {['all', ...STATUSES].map(f => (
              <button key={f} onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs capitalize transition-all ${filter === f ? 'bg-[#1a1a22] text-[#e8e8ec]' : 'text-white/25 hover:text-white/55'}`}>
                {f}
              </button>
            ))}
          </div>

          {/* Invoice list */}
          {loading ? (
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
              {[1,2,3].map(i => <div key={i} className="px-5 py-4 border-b border-white/5 h-16 animate-pulse bg-white/2" />)}
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <div className="text-5xl text-white/8 mb-4">◎</div>
              <p className="text-white/25 text-sm mb-3">No invoices {filter !== 'all' ? `with status "${filter}"` : 'yet'}</p>
              {filter === 'all' && <button onClick={() => setShowNew(true)} className="text-xs text-[#c9a84c] hover:text-[#e8c878]">Create first invoice →</button>}
            </div>
          ) : (
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
              <div className="grid grid-cols-[90px_1fr_140px_120px_120px_100px] gap-4 px-5 py-3 border-b border-white/5 text-[9px] uppercase tracking-widest text-white/20">
                <span>Invoice</span><span>Client / Matter</span><span>Total</span><span>Paid</span><span>Balance</span><span>Status</span>
              </div>
              {filteredInvoices.map((inv, i) => {
                const total   = parseFloat(inv.total_amount)
                const paid    = parseFloat(inv.amount_paid)
                const balance = total - paid
                return (
                  <div key={inv.id}
                    onClick={() => setSelected(selected === inv.id ? null : inv.id)}
                    className={`grid grid-cols-[90px_1fr_140px_120px_120px_100px] gap-4 px-5 py-4 items-center cursor-pointer transition-colors
                      ${selected === inv.id ? 'bg-[#c9a84c]/5' : 'hover:bg-white/2'}
                      ${i < filteredInvoices.length - 1 ? 'border-b border-white/5' : ''}`}>
                    <span className="text-xs font-mono text-white/40">{inv.invoice_number}</span>
                    <div>
                      <div className="text-sm text-white/65 truncate">{inv.client_name ? String(inv.client_name) : '—'}</div>
                      <div className="text-[10px] text-white/25 truncate">{inv.matter_title ? String(inv.matter_title) : 'No matter linked'}</div>
                    </div>
                    <span className="text-sm text-white/55">KES {total.toLocaleString()}</span>
                    <span className="text-sm text-emerald-400">KES {paid.toLocaleString()}</span>
                    <span className={`text-sm font-medium ${balance > 0 ? 'text-red-400' : 'text-white/25'}`}>
                      KES {balance.toLocaleString()}
                    </span>
                    <span className={`text-[10px] px-2 py-1 rounded-full border capitalize w-fit ${STATUS_STYLES[inv.status] || STATUS_STYLES.draft}`}>
                      {inv.status}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          {/* Invoice detail panel */}
          {selected && (
            <div className="mt-4 bg-[#0f0f14] border border-[#c9a84c]/20 rounded-2xl p-6">
              {loadingDetail ? (
                <div className="animate-pulse h-40 bg-white/3 rounded-xl" />
              ) : detail ? (
                <>
                  <div className="flex items-start justify-between mb-6">
                    <div>
                      <div className="text-[9px] uppercase tracking-widest text-white/20 mb-1">Invoice</div>
                      <h3 className="font-serif font-light text-xl text-[#e8e8ec]">{detail.invoice?.invoice_number}</h3>
                      <p className="text-sm text-white/30 mt-0.5">
                        {detail.invoice?.client_name ? String(detail.invoice.client_name) : '—'}
                        {detail.invoice?.matter_title ? ` · ${String(detail.invoice.matter_title)}` : ''}
                      </p>
                    </div>
                    {/* Only cancelled can be set manually */}
                    <button
                      onClick={() => handleStatusChange(selected, 'cancelled')}
                      className={`text-xs px-3 py-1.5 rounded-lg border transition-all
                        ${detail.invoice?.status === 'cancelled'
                          ? 'bg-white/5 text-white/20 border-white/8 cursor-default'
                          : 'text-red-400/50 border-red-400/20 hover:text-red-400 hover:border-red-400/40'}`}
                      disabled={detail.invoice?.status === 'cancelled'}>
                      {detail.invoice?.status === 'cancelled' ? 'Cancelled' : 'Cancel invoice'}
                    </button>
                  </div>

                  {/* Payment summary */}
                  <div className="grid grid-cols-3 gap-4 mb-6">
                    {[
                      { label: 'Total amount', value: `KES ${parseFloat(detail.invoice?.total_amount||'0').toLocaleString()}`,  color: 'text-[#e8e8ec]'   },
                      { label: 'Amount paid',  value: `KES ${parseFloat(detail.invoice?.amount_paid||'0').toLocaleString()}`,   color: 'text-emerald-400' },
                      { label: 'Balance due',  value: `KES ${(parseFloat(detail.invoice?.total_amount||'0') - parseFloat(detail.invoice?.amount_paid||'0')).toLocaleString()}`,
                        color: (parseFloat(detail.invoice?.total_amount||'0') - parseFloat(detail.invoice?.amount_paid||'0')) > 0 ? 'text-red-400' : 'text-white/25' },
                    ].map(f => (
                      <div key={f.label} className="bg-[#14141a] rounded-xl px-4 py-3">
                        <div className="text-[9px] uppercase tracking-widest text-white/20 mb-1">{f.label}</div>
                        <div className={`font-serif text-xl font-light ${f.color}`}>{f.value}</div>
                      </div>
                    ))}
                  </div>

                  {/* Status + due date */}
                  <div className="flex items-center gap-4 mb-5">
                    <span className={`text-[10px] px-3 py-1 rounded-full border capitalize ${STATUS_STYLES[detail.invoice?.status] || STATUS_STYLES.draft}`}>
                      {detail.invoice?.status}
                    </span>
                    {detail.invoice?.due_date && (
                      <span className={`text-xs ${new Date(String(detail.invoice.due_date)) < new Date() && detail.invoice.status !== 'paid' ? 'text-red-400' : 'text-white/30'}`}>
                        Due: {new Date(String(detail.invoice.due_date)).toLocaleDateString()}
                      </span>
                    )}
                  </div>

                  {/* Line items */}
                  {detail.items?.length > 0 && (
                    <div className="mb-5">
                      <div className="text-[9px] uppercase tracking-widest text-white/20 mb-3">Line items</div>
                      <div className="bg-[#14141a] rounded-xl overflow-hidden">
                        <div className="grid grid-cols-[1fr_120px] gap-3 px-4 py-2 text-[9px] uppercase tracking-widest text-white/20 border-b border-white/5">
                          <span>Description</span><span>Amount</span>
                        </div>
                        {detail.items.map((item: any) => (
                          <div key={item.id} className="grid grid-cols-[1fr_120px] gap-3 px-4 py-3 text-sm border-b border-white/5 last:border-0">
                            <span className="text-white/55">{item.description}</span>
                            <span className="text-white/55">KES {parseFloat(item.amount).toLocaleString()}</span>
                          </div>
                        ))}
                        <div className="grid grid-cols-[1fr_120px] gap-3 px-4 py-3 border-t border-white/10">
                          <span className="text-white/30 text-xs text-right">Total</span>
                          <span className="text-[#e8e8ec] text-sm font-medium">KES {parseFloat(detail.invoice?.total_amount||'0').toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Record payment */}
                  {!['paid','cancelled'].includes(detail.invoice?.status) && (
                    <button onClick={() => setShowPay(true)}
                      className="bg-[#e8e8ec] text-[#08080a] font-semibold px-5 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
                      Record payment
                    </button>
                  )}
                </>
              ) : null}
            </div>
          )}
        </div>
      </main>

      {/* New invoice modal */}
      {showNew && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 px-4 overflow-y-auto py-8">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-lg my-auto">
            <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-6">New Invoice</h2>
            {error && <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm px-4 py-3 rounded-xl mb-4">{error}</div>}

            <div className="flex flex-col gap-5">

              {/* ID lookup */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Client national ID *</label>
                <div className="flex gap-2">
                  <input type="text" value={idInput}
                    onChange={e => setIdInput(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleLookup()}
                    placeholder="Enter national ID number" className={inp} />
                  <button onClick={handleLookup} disabled={!idInput || lookingUp}
                    className="bg-[#1a1a22] border border-white/10 text-white/55 px-4 py-2.5 rounded-xl text-sm hover:border-white/20 transition-all disabled:opacity-40 whitespace-nowrap">
                    {lookingUp ? '...' : 'Look up'}
                  </button>
                </div>
                {lookupError && <p className="text-xs text-red-400">{lookupError}</p>}
              </div>

              {/* Client card */}
              {lookupResult?.client && (
                <div className="bg-[#c9a84c]/5 border border-[#c9a84c]/20 rounded-xl px-4 py-3">
                  <div className="text-sm font-medium text-[#c9a84c] mb-1">{lookupResult.client.full_name}</div>
                  <div className="text-[10px] text-white/30">
                    ID: {lookupResult.client.id_number} · {lookupResult.client.phone || 'No phone'} · {lookupResult.client.email || 'No email'}
                  </div>
                </div>
              )}

              {/* Matter */}
              {lookupResult?.matters?.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Matter <span className="normal-case text-white/20">(optional)</span></label>
                  <select value={selectedMatterID} onChange={e => setSelectedMatterID(e.target.value)} className={inp}>
                    <option value="">— Select matter —</option>
                    {lookupResult.matters.map((m: any) => (
                      <option key={m.id} value={m.id}>{m.title} ({m.status})</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Line items — description + amount only */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Fee items *</label>
                  <button onClick={() => setItems([...items, { description: '', amount: 0 }])}
                    className="text-[10px] text-[#c9a84c] hover:text-[#e8c878] transition-colors">+ Add item</button>
                </div>
                {items.map((item, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input type="text" placeholder="e.g. Retainer fee, Court attendance..."
                      value={item.description}
                      onChange={e => updateItem(idx, 'description', e.target.value)}
                      className="flex-1 bg-[#14141a] border border-white/8 rounded-lg px-3 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40" />
                    <input type="number" placeholder="KES"
                      value={item.amount || ''}
                      onChange={e => updateItem(idx, 'amount', parseFloat(e.target.value) || 0)}
                      className="w-32 bg-[#14141a] border border-white/8 rounded-lg px-3 py-2.5 text-sm text-[#e8e8ec] outline-none focus:border-[#c9a84c]/40" />
                    {items.length > 1 && (
                      <button onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        className="text-red-400/40 hover:text-red-400 text-xl transition-colors leading-none">×</button>
                    )}
                  </div>
                ))}
                {subtotal > 0 && (
                  <div className="flex justify-end text-sm text-white/45 mt-1 pr-10">
                    Total: <span className="text-[#e8e8ec] ml-2 font-medium">KES {subtotal.toLocaleString()}</span>
                  </div>
                )}
              </div>

              {/* Due date + notes */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Due date</label>
                  <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className={inp} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[9px] uppercase tracking-widest text-white/30">Notes</label>
                  <input type="text" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional" className={inp} />
                </div>
              </div>

              <div className="flex gap-3 mt-1">
                <button onClick={handleCancelClick}
                  className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">
                  Cancel
                </button>
                <button onClick={() => handleCreate(false)}
                  disabled={!lookupResult?.client || items.every(i => !i.description || !i.amount) || saving}
                  className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity disabled:opacity-40">
                  {saving ? 'Creating...' : 'Create invoice'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discard / Save as draft prompt */}
      {showDiscard && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[60] px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-7 w-full max-w-sm">
            <h3 className="font-serif font-light text-lg text-[#e8e8ec] mb-2">Save as draft?</h3>
            <p className="text-sm text-white/35 mb-6">You have unsaved invoice data. Save it as a draft to continue later, or discard it.</p>
            <div className="flex gap-3">
              <button onClick={() => { setShowDiscard(false); setShowNew(false); resetForm() }}
                className="flex-1 border border-red-400/20 text-red-400/60 hover:text-red-400 py-2.5 rounded-xl text-sm transition-all">
                Discard
              </button>
              <button onClick={() => handleCreate(true)}
                disabled={!lookupResult?.client || saving}
                className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 disabled:opacity-40">
                {saving ? 'Saving...' : 'Save as draft'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pay modal */}
      {showPay && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 px-4">
          <div className="bg-[#0f0f14] border border-white/10 rounded-2xl p-8 w-full max-w-sm">
            <h2 className="font-serif font-light text-xl text-[#e8e8ec] mb-1">Record Payment</h2>
            <p className="text-sm text-white/30 mb-6">
              Balance: <span className="text-red-400">KES {(parseFloat(detail?.invoice?.total_amount||'0') - parseFloat(detail?.invoice?.amount_paid||'0')).toLocaleString()}</span>
            </p>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">Amount received (KES) *</label>
                <input type="text" inputMode="numeric" value={payAmount}
                  onChange={e => setPayAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                  placeholder="0" className={inp} autoFocus />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[9px] uppercase tracking-widest text-white/30">M-Pesa reference <span className="normal-case text-white/20">(optional)</span></label>
                <input type="text" value={payRef}
                  onChange={e => setPayRef(e.target.value)}
                  placeholder="e.g. QHG7XXXXXX" className={inp} />
              </div>
              <div className="flex gap-3 mt-1">
                <button onClick={() => { setShowPay(false); setPayAmount(''); setPayRef('') }}
                  className="flex-1 border border-white/8 text-white/35 py-2.5 rounded-xl text-sm hover:border-white/15 transition-all">Cancel</button>
                <button onClick={handlePay} disabled={!payAmount || paying}
                  className="flex-1 bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity disabled:opacity-40">
                  {paying ? 'Saving...' : 'Record payment'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
