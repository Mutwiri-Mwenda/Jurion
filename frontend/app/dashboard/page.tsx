'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth'
import Sidebar from '@/components/Sidebar'
import UpgradeModal from '@/components/UpgradeModal'
import api from '@/lib/api'

const QUICK = [
  { label: 'New Matter',    href: '/matters',   icon: '⊟', desc: 'Open a client matter',       color: 'text-[#c9a84c]',   proOnly: false },
  { label: 'AI Research',   href: '/research',  icon: '⌕', desc: 'Search Kenyan judgments',    color: 'text-[#c9a84c]',   proOnly: false },
  { label: 'New Invoice',   href: '/invoices',  icon: '$', desc: 'Bill a client via M-Pesa',   color: 'text-emerald-400', proOnly: false },
  { label: 'Add Client',    href: '/clients',   icon: '◎', desc: 'Register a new client',      color: 'text-blue-400',    proOnly: false },
  { label: 'AI Workflows',  href: '/workflows', icon: '🤖', desc: 'Automate legal processes',  color: 'text-purple-400',  proOnly: true  },
  { label: 'Client Portal', href: '/portal',    icon: '🔗', desc: 'Manage client access',      color: 'text-indigo-400',  proOnly: true  },
]

const STATUS_STYLES: Record<string, string> = {
  active:     'bg-emerald-400/10 text-emerald-400',
  pending:    'bg-yellow-400/10 text-yellow-400',
  closed:     'bg-white/5 text-white/25',
  draft:      'bg-white/5 text-white/25',
  adjourned:  'bg-blue-400/10 text-blue-400',
}

const EVENT_STYLES: Record<string, string> = {
  hearing:    'bg-red-400/10 text-red-400',
  mention:    'bg-yellow-400/10 text-yellow-400',
  deadline:   'bg-orange-400/10 text-orange-400',
  meeting:    'bg-blue-400/10 text-blue-400',
  other:      'bg-white/5 text-white/30',
}

export default function DashboardPage() {
  const { user, loading: authLoading, refreshUser } = useAuth()
  const [upgradeMsg, setUpgradeMsg] = useState<string | null>(null)
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  // After Paystack redirects back, verify the payment and refresh the plan.
  // Paystack appends ?reference=REF&trxref=REF to the callback URL.
  // We call /billing/verify which hits Paystack's API and updates users.plan in the DB,
  // then refreshUser() pulls the new plan into localStorage / React context.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params  = new URLSearchParams(window.location.search)
    const ref     = params.get('reference') || params.get('trxref')
    if (!ref) return

    api.get(`/billing/verify?reference=${ref}`)
      .then(() => refreshUser())
      .catch(console.error)
      .finally(() => window.history.replaceState({}, '', '/dashboard'))
  }, [])

  const [stats, setStats]             = useState<any>(null)
  const [recentMatters, setRecent]    = useState<any[]>([])
  const [upcomingEvents, setEvents]   = useState<any[]>([])
  const [revenueVisible, setRevenue]  = useState(true)
  const [loading, setLoading]         = useState(true)

  useEffect(() => {
    if (authLoading) return
    let cancelled = false
    api.get('/dashboard/stats')
      .then(res => {
        if (cancelled) return
        setStats(res.data.stats)
        setRecent(res.data.recent_matters || [])
        setEvents(res.data.upcoming_events || [])
        setRevenue(res.data.revenue_visible !== false)
      })
      .catch(console.error)
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [authLoading])

  const fmt = (n: number) => n?.toLocaleString() ?? '0'

  const BASE_STAT_CARDS = [
    { label: 'Active matters', value: loading ? '—' : String(stats?.active_matters ?? 0), icon: '⊟', color: 'text-[#c9a84c]',  bg: 'bg-[#c9a84c]/8',   border: 'border-[#c9a84c]/15' },
    { label: 'Total clients',  value: loading ? '—' : String(stats?.total_clients ?? 0),  icon: '◎', color: 'text-blue-400',    bg: 'bg-blue-400/8',    border: 'border-blue-400/15'  },
  ]

  const FINANCIAL_STAT_CARDS = [
    { label: 'Outstanding', value: loading ? '—' : `KES ${fmt(stats?.outstanding_amount)}`, icon: '₭', color: 'text-red-400',     bg: 'bg-red-400/8',     border: 'border-red-400/15'    },
    { label: 'Collected',   value: loading ? '—' : `KES ${fmt(stats?.collected_amount)}`,   icon: '$', color: 'text-emerald-400', bg: 'bg-emerald-400/8', border: 'border-emerald-400/15'},
  ]

  const STAT_CARDS = revenueVisible ? [...BASE_STAT_CARDS, ...FINANCIAL_STAT_CARDS] : BASE_STAT_CARDS

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Dashboard" />
      <main className="flex-1 overflow-y-auto">

        {/* Header */}
        <div className="px-8 pt-8 pb-6 border-b border-white/5">
          <p className="text-[10px] uppercase tracking-widest text-white/20 mb-1">{greeting}</p>
          <h1 className="font-serif font-light text-3xl text-[#e8e8ec]">{user?.full_name ?? 'Advocate'}</h1>
          {stats && (
            <p className="text-sm text-white/25 mt-1">
              {stats.overdue_invoices > 0 && (
                <span className="text-red-400">{stats.overdue_invoices} overdue invoice{stats.overdue_invoices > 1 ? 's' : ''} · </span>
              )}
              {stats.draft_invoices > 0 && (
                <span className="text-white/30">{stats.draft_invoices} draft invoice{stats.draft_invoices > 1 ? 's' : ''}</span>
              )}
            </p>
          )}
        </div>

        <div className="px-8 py-8 max-w-5xl flex flex-col gap-8">

          {/* Stats */}
          <div className={`grid gap-3 ${revenueVisible ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-2'}`}>
            {STAT_CARDS.map(s => (
              <div key={s.label} className={`${s.bg} border ${s.border} rounded-2xl p-5`}>
                <div className={`text-lg mb-3 ${s.color}`}>{s.icon}</div>
                <div className={`font-serif font-light text-3xl mb-1 ${loading ? 'animate-pulse text-white/10' : 'text-[#e8e8ec]'}`}>
                  {s.value}
                </div>
                <div className="text-xs text-white/25">{s.label}</div>
              </div>
            ))}
          </div>

          {/* Quick actions */}
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-3">Quick actions</div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {QUICK.map(q => {
                const plan = user?.plan ?? 'free'
                const locked = q.proOnly && plan !== 'pro'
                if (locked) return (
                  <button key={q.label} onClick={() => setUpgradeMsg(`${q.label} is a Pro feature.`)}
                    className="bg-[#0f0f14] border border-white/5 rounded-xl p-4 hover:border-white/10 transition-all group text-left relative">
                    <div className={`text-base mb-2 ${q.color} opacity-40`}>{q.icon}</div>
                    <div className="text-sm text-white/30 font-medium">{q.label}</div>
                    <div className="text-[10px] text-white/15 mt-0.5">{q.desc}</div>
                    <span className="absolute top-3 right-3 text-[8px] uppercase tracking-widest text-[#c9a84c]/60 border border-[#c9a84c]/20 px-1.5 py-0.5 rounded-full">Pro</span>
                  </button>
                )
                return (
                  <Link key={q.label} href={q.href}
                    className="bg-[#0f0f14] border border-white/5 rounded-xl p-4 hover:border-white/10 transition-all group">
                    <div className={`text-base mb-2 ${q.color}`}>{q.icon}</div>
                    <div className="text-sm text-[#e8e8ec] font-medium group-hover:text-white transition-colors">{q.label}</div>
                    <div className="text-[10px] text-white/25 mt-0.5">{q.desc}</div>
                  </Link>
                )
              })}
            </div>
          </div>

          {/* Recent matters + upcoming events */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            {/* Recent matters */}
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="text-[10px] uppercase tracking-widest text-white/20">Recent matters</div>
                <Link href="/matters" className="text-[10px] text-[#c9a84c] hover:text-[#e8c878]">View all →</Link>
              </div>
              {loading ? (
                <div className="space-y-3">
                  {[1,2,3].map(i => <div key={i} className="h-10 bg-white/3 rounded-lg animate-pulse" />)}
                </div>
              ) : recentMatters.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-white/20 text-sm">No matters yet</p>
                  <Link href="/matters" className="text-xs text-[#c9a84c] hover:text-[#e8c878] mt-2 inline-block">Open first matter →</Link>
                </div>
              ) : (
                <div className="space-y-1">
                  {recentMatters.map((m: any) => (
                    <Link key={m.id} href={`/matters`}
                      className="flex items-center justify-between py-2.5 px-3 rounded-lg hover:bg-white/3 transition-colors group">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm text-white/65 truncate group-hover:text-white/80">{m.title}</div>
                        <div className="text-[10px] text-white/25 truncate">{m.client_name || 'No client'}</div>
                      </div>
                      <span className={`text-[9px] px-2 py-0.5 rounded-full ml-2 capitalize ${STATUS_STYLES[m.status] || STATUS_STYLES.draft}`}>
                        {m.status}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming events */}
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="text-[10px] uppercase tracking-widest text-white/20">Upcoming events</div>
                <Link href="/calendar" className="text-[10px] text-[#c9a84c] hover:text-[#e8c878]">View all →</Link>
              </div>
              {loading ? (
                <div className="space-y-3">
                  {[1,2,3].map(i => <div key={i} className="h-10 bg-white/3 rounded-lg animate-pulse" />)}
                </div>
              ) : upcomingEvents.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-white/20 text-sm">No upcoming events</p>
                  <Link href="/calendar" className="text-xs text-[#c9a84c] hover:text-[#e8c878] mt-2 inline-block">Add event →</Link>
                </div>
              ) : (
                <div className="space-y-1">
                  {upcomingEvents.map((e: any) => (
                    <div key={e.id} className="flex items-center justify-between py-2.5 px-3 rounded-lg hover:bg-white/3 transition-colors">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm text-white/65 truncate">{e.title}</div>
                        <div className="text-[10px] text-white/25">
                          {e.matter_title || 'No matter'} · {new Date(e.event_date).toLocaleDateString('en-KE', { day:'numeric', month:'short' })}
                        </div>
                      </div>
                      <span className={`text-[9px] px-2 py-0.5 rounded-full ml-2 capitalize ${EVENT_STYLES[e.event_type] || EVENT_STYLES.other}`}>
                        {e.event_type}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        </div>
      </main>
      {upgradeMsg && <UpgradeModal onClose={() => setUpgradeMsg(null)} message={upgradeMsg} />}
    </div>
  )
}
