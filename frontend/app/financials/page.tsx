'use client'
import { useState, useEffect } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface Summary {
  total_billed: number; total_collected: number; total_outstanding: number
  total_overdue: number; total_invoices: number; paid_invoices: number
  partial_invoices: number; overdue_invoices: number; collection_rate: number
}
interface MonthData { month: string; billed: number; collected: number }
interface MatterRevenue { title: string; invoice_count: number; billed: number; collected: number }
interface Payment { amount: number; method: string; mpesa_code: string; paid_at: string; invoice_number: string; client_name: string }

const fmt = (n: number) => `KES ${n.toLocaleString('en-KE', { minimumFractionDigits: 0 })}`
const pct = (a: number, b: number) => b === 0 ? 0 : Math.round((a / b) * 100)

export default function FinancialsPage() {
  const [summary, setSummary]         = useState<Summary|null>(null)
  const [trend, setTrend]             = useState<MonthData[]>([])
  const [topMatters, setTopMatters]   = useState<MatterRevenue[]>([])
  const [payments, setPayments]       = useState<Payment[]>([])
  const [period, setPeriod]           = useState('all')
  const [loading, setLoading]         = useState(true)

  useEffect(() => {
    setLoading(true)
    api.get(`/financials?period=${period}`)
      .then(res => {
        setSummary(res.data.summary)
        setTrend(res.data.trend || [])
        setTopMatters(res.data.top_matters || [])
        setPayments(res.data.recent_payments || [])
      }).finally(() => setLoading(false))
  }, [period])

  const maxBilled = Math.max(...trend.map(t => t.billed), 1)

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Financials" />
      <main className="flex-1 overflow-y-auto px-8 py-6">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Financials</h1>
            <p className="text-white/25 text-sm mt-1">Revenue, collections and payment activity</p>
          </div>
          <div className="flex gap-1 bg-[#0f0f14] border border-white/5 rounded-xl p-1">
            {[['month','This Month'],['quarter','Quarter'],['year','This Year'],['all','All Time']].map(([v,l]) => (
              <button key={v} onClick={() => setPeriod(v)}
                className={`px-3 py-1.5 rounded-lg text-xs transition-all
                  ${period === v ? 'bg-[#1a1a22] text-[#e8e8ec]' : 'text-white/25 hover:text-white/55'}`}>
                {l}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-4 gap-4 mb-8">
            {[1,2,3,4].map(i => <div key={i} className="h-28 bg-[#0f0f14] rounded-2xl animate-pulse" />)}
          </div>
        ) : summary && (
          <>
            {/* Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              {[
                { label: 'Total Billed',      value: fmt(summary.total_billed),      sub: `${summary.total_invoices} invoices`,         color: 'text-[#e8e8ec]' },
                { label: 'Collected',         value: fmt(summary.total_collected),   sub: `${Math.round(summary.collection_rate)}% collection rate`, color: 'text-emerald-400' },
                { label: 'Outstanding',       value: fmt(summary.total_outstanding), sub: `${summary.partial_invoices} partial`,         color: 'text-yellow-400' },
                { label: 'Overdue',           value: fmt(summary.total_overdue),     sub: `${summary.overdue_invoices} invoices`,        color: 'text-red-400' },
              ].map(s => (
                <div key={s.label} className="bg-[#0f0f14] border border-white/5 rounded-2xl px-5 py-4">
                  <div className="text-[10px] uppercase tracking-widest text-white/25 mb-2">{s.label}</div>
                  <div className={`text-xl font-semibold ${s.color} mb-1`}>{s.value}</div>
                  <div className="text-[10px] text-white/25">{s.sub}</div>
                </div>
              ))}
            </div>

            {/* Collection rate bar */}
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl px-6 py-5 mb-6">
              <div className="flex items-center justify-between mb-3">
                <div className="text-xs text-white/40">Collection Rate</div>
                <div className="text-sm font-semibold text-[#e8e8ec]">{Math.round(summary.collection_rate)}%</div>
              </div>
              <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-[#c9a84c] to-emerald-400 rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(summary.collection_rate, 100)}%` }} />
              </div>
              <div className="flex justify-between mt-2 text-[9px] text-white/20">
                <span>0%</span><span>50%</span><span>100%</span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
              {/* Revenue trend */}
              <div className="bg-[#0f0f14] border border-white/5 rounded-2xl px-6 py-5">
                <div className="text-xs text-white/40 mb-4">Revenue Trend — Last 12 Months</div>
                {trend.length === 0 ? (
                  <div className="text-center py-8 text-white/15 text-xs">No data for this period</div>
                ) : (
                  <div className="flex items-end gap-2 h-32">
                    {trend.map((t, i) => (
                      <div key={i} className="flex-1 flex flex-col items-center gap-1">
                        <div className="w-full flex flex-col justify-end gap-0.5" style={{height:'100px'}}>
                          <div className="w-full bg-[#c9a84c]/20 rounded-sm transition-all"
                            style={{height:`${pct(t.billed, maxBilled)}%`, minHeight: t.billed > 0 ? '2px' : '0'}} />
                          <div className="w-full bg-emerald-400/40 rounded-sm transition-all"
                            style={{height:`${pct(t.collected, maxBilled)}%`, minHeight: t.collected > 0 ? '2px' : '0'}} />
                        </div>
                        <div className="text-[8px] text-white/20 whitespace-nowrap">{t.month}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-4 mt-3">
                  <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-sm bg-[#c9a84c]/40"/><span className="text-[9px] text-white/25">Billed</span></div>
                  <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-sm bg-emerald-400/40"/><span className="text-[9px] text-white/25">Collected</span></div>
                </div>
              </div>

              {/* Top matters */}
              <div className="bg-[#0f0f14] border border-white/5 rounded-2xl px-6 py-5">
                <div className="text-xs text-white/40 mb-4">Top Matters by Revenue</div>
                {topMatters.length === 0 ? (
                  <div className="text-center py-8 text-white/15 text-xs">No matter revenue data</div>
                ) : (
                  <div className="space-y-3">
                    {topMatters.map((m, i) => (
                      <div key={i}>
                        <div className="flex items-center justify-between mb-1">
                          <div className="text-xs text-white/55 truncate flex-1 mr-3">{m.title}</div>
                          <div className="text-xs text-[#e8e8ec] font-medium whitespace-nowrap">{fmt(m.billed)}</div>
                        </div>
                        <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                          <div className="h-full bg-[#c9a84c]/40 rounded-full"
                            style={{width:`${pct(m.collected, m.billed)}%`}} />
                        </div>
                        <div className="text-[9px] text-white/20 mt-0.5">{fmt(m.collected)} collected · {m.invoice_count} invoices</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Recent payments */}
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl px-6 py-5">
              <div className="text-xs text-white/40 mb-4">Recent Payments</div>
              {payments.length === 0 ? (
                <div className="text-center py-8 text-white/15 text-xs">No payments recorded yet</div>
              ) : (
                <div className="space-y-2">
                  {payments.map((p, i) => (
                    <div key={i} className="flex items-center gap-4 py-2.5 border-b border-white/4 last:border-0">
                      <div className="w-8 h-8 rounded-full bg-emerald-400/10 flex items-center justify-center flex-shrink-0">
                        <span className="text-[10px] text-emerald-400">{p.method === 'mpesa' ? 'M' : '₦'}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-white/60">{p.client_name}</div>
                        <div className="text-[10px] text-white/25">
                          {p.invoice_number && `${String(p.invoice_number)} · `}
                          {p.method?.toUpperCase()}
                          {p.mpesa_code && ` · ${String(p.mpesa_code)}`}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-medium text-emerald-400">{fmt(p.amount)}</div>
                        <div className="text-[9px] text-white/20">
                          {p.paid_at ? new Date(String(p.paid_at)).toLocaleDateString('en-KE', {day:'numeric',month:'short'}) : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
