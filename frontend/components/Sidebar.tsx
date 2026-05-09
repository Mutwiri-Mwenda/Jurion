'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/lib/auth'
import UpgradeModal from './UpgradeModal'

const NAV = [
  { href: '/dashboard',       label: 'Dashboard',      icon: '▦', section: 'main'     },
  { href: '/research',        label: 'Research',        icon: '⌕', section: 'main'     },
  { href: '/matters',         label: 'Matters',         icon: '⊟', section: 'practice' },
  { href: '/clients',         label: 'Clients',         icon: '◎', section: 'practice' },
  { href: '/tasks',           label: 'Tasks',           icon: '✓', section: 'practice' },
  { href: '/notes',           label: 'Notes',           icon: '✎', section: 'practice' },
  { href: '/documents',       label: 'Documents',       icon: '📎', section: 'practice' },
  { href: '/calendar',        label: 'Calendar',        icon: '⊞', section: 'practice' },
  { href: '/invoices',        label: 'Invoices',        icon: '$', section: 'practice' },
  { href: '/financials',      label: 'Financials',      icon: '₊', section: 'advanced', permission: 'view_financials' as const },
  { href: '/portal',          label: 'Client Portal',   icon: '🔗', section: 'advanced', permission: 'setup_client_portal' as const },
  { href: '/drafting',        label: 'AI Drafting',     icon: '✍', section: 'advanced' },
  { href: '/knowledge',       label: 'Knowledge Base',  icon: '◈', section: 'advanced' },
  { href: '/tabular-review',  label: 'Tabular Review',  icon: '⊞', section: 'advanced' },
  { href: '/intake',          label: 'Intake Forms',    icon: '◻', section: 'advanced' },
  { href: '/workflows',       label: 'Workflows',       icon: '🤖', section: 'advanced' },
  { href: '/settings/team',   label: 'Team',            icon: '👥', section: 'advanced', permission: 'manage_team' as const },
  { href: '/billing',         label: 'Billing',         icon: '💳', section: 'advanced', permission: 'manage_billing' as const },
]

// Modules locked by plan. Clicking a locked item opens the upgrade modal.
const LOCKED: Record<string, Set<string>> = {
  free:    new Set(['/calendar', '/financials', '/portal', '/drafting', '/knowledge', '/tabular-review', '/workflows', '/settings/team']),
  starter: new Set(['/calendar', '/portal', '/workflows']),
  pro:     new Set(),
}

const LOCK_REASONS: Record<string, string> = {
  '/calendar':       'Court calendar & deadlines is a Pro feature',
  '/portal':         'Client portal access is a Pro feature',
  '/workflows':      'Workflow automation is a Pro feature',
  '/drafting':       'AI document drafting is available on Starter and above',
  '/knowledge':      'Firm Knowledge Base is available on Starter and above',
  '/tabular-review': 'Tabular Review is available on Starter and above',
  '/financials':     'Financial analytics is available on Starter and above',
  '/settings/team':  'Team management is available on Starter and above — invite colleagues and assign roles',
}

export default function Sidebar({ active }: { active: string }) {
  const { user, logout, can } = useAuth()
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [upgradeMessage, setUpgradeMessage] = useState<string | undefined>()

  // Firm members inherit their firm owner's plan for feature access
  const rawPlan = (user?.firm_id && user?.firm_plan) ? user.firm_plan : (user?.plan ?? 'free')
  const plan = (rawPlan === 'advocate' || rawPlan === 'student') ? 'free' : rawPlan
  const locked = LOCKED[plan] ?? LOCKED['free']

  const openUpgrade = (href: string) => {
    setUpgradeMessage(LOCK_REASONS[href])
    setShowUpgrade(true)
  }

  const sections: Array<{ key: string; label: string }> = [
    { key: 'main',     label: 'Main'     },
    { key: 'practice', label: 'Practice' },
    { key: 'advanced', label: 'Advanced' },
  ]

  return (
    <>
      <aside className="w-56 flex-shrink-0 bg-[#0c0c0f] border-r border-white/5 flex flex-col py-5 px-3 h-screen sticky top-0">
        <Link href="/" className="font-serif text-xl font-light tracking-tight px-3 mb-8">
          <span className="text-[#c9a84c]">J</span>urion
        </Link>

        <nav className="flex flex-col gap-0.5 flex-1 overflow-y-auto">
          {sections.map(({ key, label }) => {
            const items = NAV.filter(n => n.section === key)
            return (
              <div key={key}>
                <div className="text-[9px] uppercase tracking-widest text-white/15 px-3 mt-4 mb-2 first:mt-0">
                  {label}
                </div>
                {items.map(item => {
                  // Hide items the user's firm role doesn't allow
                  if (item.permission && !can(item.permission)) return null

                  const isLocked  = locked.has(item.href)
                  const isActive  = active === item.label

                  if (isLocked) {
                    return (
                      <button key={item.href}
                        onClick={() => openUpgrade(item.href)}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all text-white/18 hover:text-white/35 hover:bg-white/3 cursor-pointer group">
                        <span className="text-sm w-4 text-center opacity-40">{item.icon}</span>
                        <span className="flex-1 text-left">{item.label}</span>
                        <span className="text-[9px] text-white/20 group-hover:text-white/40">🔒</span>
                      </button>
                    )
                  }

                  return (
                    <Link key={item.href} href={item.href}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
                        isActive
                          ? 'bg-[#c9a84c]/10 text-[#c9a84c]'
                          : 'text-white/30 hover:text-white/70 hover:bg-white/4'
                      }`}>
                      <span className="text-sm w-4 text-center opacity-70">{item.icon}</span>
                      {item.label}
                    </Link>
                  )
                })}
              </div>
            )
          })}
        </nav>

        {/* User */}
        <div className="border-t border-white/5 pt-4 mt-4">
          <div className="flex items-center gap-3 px-3 mb-3">
            <div className="w-7 h-7 rounded-full bg-[#c9a84c]/15 text-[#c9a84c] flex items-center justify-center text-xs font-semibold font-serif flex-shrink-0">
              {user?.full_name?.[0] || 'U'}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-white/60 truncate">{user?.full_name}</div>
              <div className="text-[10px] text-white/25 capitalize">
                {typeof user?.firm_role === 'string'
                  ? user.firm_role.replace('_', ' ')
                  : plan === 'free' ? 'Free' : plan + ' plan'}
              </div>
            </div>
          </div>

          {plan === 'free' && can('manage_billing') && (
            <button onClick={() => { setUpgradeMessage(undefined); setShowUpgrade(true) }}
              className="w-full mb-2 text-[10px] text-[#c9a84c] border border-[#c9a84c]/20 rounded-lg py-1.5 hover:bg-[#c9a84c]/8 transition-all">
              Upgrade plan ↑
            </button>
          )}

          <button onClick={logout}
            className="w-full text-xs text-white/20 border border-white/8 rounded-lg py-2 hover:text-white/50 hover:border-white/15 transition-all">
            Sign out
          </button>
        </div>
      </aside>

      {showUpgrade && (
        <UpgradeModal
          message={upgradeMessage}
          onClose={() => setShowUpgrade(false)}
        />
      )}
    </>
  )
}
