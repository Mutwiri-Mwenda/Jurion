'use client'
import Link from 'next/link'
import { useAuth } from '@/lib/auth'

const NAV = [
  { href: '/dashboard',       label: 'Dashboard',      icon: '▦' },
  { href: '/research',        label: 'Research',        icon: '⌕' },
  { href: '/matters',         label: 'Matters',         icon: '⊟' },
  { href: '/clients',         label: 'Clients',         icon: '◎' },
  { href: '/tasks',           label: 'Tasks',           icon: '✓' },
  { href: '/notes',           label: 'Notes',           icon: '✎' },
  { href: '/documents',       label: 'Documents',       icon: '📎' },
  { href: '/calendar',        label: 'Calendar',        icon: '⊞' },
  { href: '/invoices',        label: 'Invoices',        icon: '$' },
  { href: '/financials',      label: 'Financials',      icon: '₊' },
  { href: '/portal',          label: 'Client Portal',   icon: '🔗' },
  { href: '/drafting',        label: 'AI Drafting',     icon: '✍' },
  { href: '/tabular-review',  label: 'Tabular Review',  icon: '⊞' },
  { href: '/billing',         label: 'Billing',         icon: '💳' },
]

export default function Sidebar({ active }: { active: string }) {
  const { user, logout } = useAuth()

  return (
    <aside className="w-56 flex-shrink-0 bg-[#0c0c0f] border-r border-white/5 flex flex-col py-5 px-3 h-screen sticky top-0">
      {/* Logo */}
      <Link href="/" className="font-serif text-xl font-light tracking-tight px-3 mb-8">
        <span className="text-[#c9a84c]">J</span>urion
      </Link>

      {/* Nav */}
      <nav className="flex flex-col gap-0.5 flex-1 overflow-y-auto">
        <div className="text-[9px] uppercase tracking-widest text-white/15 px-3 mb-2">Main</div>
        {NAV.slice(0, 2).map((item) => (
          <Link key={item.href} href={item.href}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
              active === item.label
                ? 'bg-[#c9a84c]/10 text-[#c9a84c]'
                : 'text-white/30 hover:text-white/70 hover:bg-white/4'
            }`}
          >
            <span className="text-sm w-4 text-center opacity-70">{item.icon}</span>
            {item.label}
          </Link>
        ))}

        <div className="text-[9px] uppercase tracking-widest text-white/15 px-3 mt-4 mb-2">Practice</div>
        {NAV.slice(2, 9).map((item) => (
          <Link key={item.href} href={item.href}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
              active === item.label
                ? 'bg-[#c9a84c]/10 text-[#c9a84c]'
                : 'text-white/30 hover:text-white/70 hover:bg-white/4'
            }`}
          >
            <span className="text-sm w-4 text-center opacity-70">{item.icon}</span>
            {item.label}
          </Link>
        ))}

        <div className="text-[9px] uppercase tracking-widest text-white/15 px-3 mt-4 mb-2">Advanced</div>
        {NAV.slice(9).map((item) => (
          <Link key={item.href} href={item.href}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
              active === item.label
                ? 'bg-[#c9a84c]/10 text-[#c9a84c]'
                : 'text-white/30 hover:text-white/70 hover:bg-white/4'
            }`}
          >
            <span className="text-sm w-4 text-center opacity-70">{item.icon}</span>
            {item.label}
          </Link>
        ))}
      </nav>

      {/* User */}
      <div className="border-t border-white/5 pt-4 mt-4">
        <div className="flex items-center gap-3 px-3 mb-3">
          <div className="w-7 h-7 rounded-full bg-[#c9a84c]/15 text-[#c9a84c] flex items-center justify-center text-xs font-semibold font-serif flex-shrink-0">
            {user?.full_name?.[0] || 'U'}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-white/60 truncate">{user?.full_name}</div>
            <div className="text-[10px] text-white/25 capitalize">{user?.plan} plan</div>
          </div>
        </div>
        <button
          onClick={logout}
          className="w-full text-xs text-white/20 border border-white/8 rounded-lg py-2 hover:text-white/50 hover:border-white/15 transition-all"
        >
          Sign out
        </button>
      </div>
    </aside>
  )
}