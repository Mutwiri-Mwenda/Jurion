'use client'
import Link from 'next/link'
import { useState, useEffect } from 'react'

const COURTS = [
  'Supreme Court of Kenya', 'Court of Appeal', 'High Court',
  'Employment & Labour Relations Court', 'Environment & Land Court',
  "Magistrate's Court", "Kadhis' Court", 'Small Claims Court',
]

const STATS = [
  { value: '300K+', label: 'Kenyan judgments' },
  { value: '8', label: 'Courts covered' },
  { value: '<3s', label: 'Average search time' },
  { value: '0', label: 'Hallucinated citations' },
]

export default function Home() {
  const [activeResearch, setActiveResearch] = useState(0)
  const [activeCaseTab, setActiveCaseTab]   = useState(0)
  const [activePortal, setActivePortal]     = useState(0)
  const [scrollPos, setScrollPos] = useState(0)

  useEffect(() => {
    let frame: number
    const animate = () => {
      setScrollPos((p) => (p + 0.4) % (COURTS.length * 220))
      frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [])

  const researchFeatures = [
    {
      icon: '⚖',
      tag: 'Unique',
      title: 'Judicial Pattern Recognition',
      headline: 'Know how each judge\nrules before you file.',
      desc: 'Track how specific judges rule on similar cases. Predict outcomes based on judicial history, preferred legal reasoning, and win/loss patterns. No other tool in Kenya has this.',
      bullets: ['Judge win/loss ratios by case type', 'Preferred legal reasoning patterns', 'Average time to judgment', 'Most cited cases per judge'],
    },
    {
      icon: '🔗',
      tag: 'Research',
      title: 'Statute-Case Connections',
      headline: 'See how statutes are\ninterpreted in court.',
      desc: 'Instantly see how any Kenyan statute has been interpreted across thousands of cases. Find supporting precedents and understand how courts have applied the law over time.',
      bullets: ['Map any Act to its case history', 'Find supporting & opposing precedents', 'Track interpretation shifts over time', 'Constitutional Article mapping'],
    },
    {
      icon: '🗺',
      tag: 'Intelligence',
      title: 'Precedent Mapping',
      headline: 'Visualize how cases\nbuild on each other.',
      desc: 'See the full chain of legal precedent. Identify the strongest foundational cases, understand how law has evolved, and find the cases most likely to win your argument.',
      bullets: ['Visual precedent chains', 'Strength ranking of cases', 'Overruled case detection', 'Cross-court precedent tracking'],
    },
  ]

  const caseModules = [
    {
      icon: '🤖',
      tag: 'AI',
      title: 'AI Workflows',
      headline: 'Automate your legal\nprocesses with AI.',
      desc: 'Intelligent workflows that automate repetitive legal tasks. Draft letters, generate matter summaries, auto-fill court forms, and set up automated client updates — all powered by AI trained on Kenyan law.',
      bullets: ['Auto-draft court letters', 'Matter summary generation', 'Deadline auto-calculation', 'Client update automation'],
    },
    {
      icon: '💰',
      tag: 'Finance',
      title: 'Financials',
      headline: 'Full financial control\nof your practice.',
      desc: 'Track every shilling. Revenue, expenses, outstanding invoices, M-Pesa payments, and financial reports. Know exactly how your practice is performing at any moment.',
      bullets: ['M-Pesa payment collection', 'Invoice generation & tracking', 'Revenue vs expense reports', 'Tax-ready financial exports'],
    },
    {
      icon: '📊',
      tag: 'Overview',
      title: 'Dashboard',
      headline: 'Your practice at\na glance.',
      desc: 'One screen shows you everything — active matters, upcoming deadlines, unpaid invoices, recent client activity, and AI research history. Start every day knowing exactly what needs your attention.',
      bullets: ['Active matters overview', 'Deadline countdown tracker', 'Revenue snapshot', 'AI research history'],
    },
    {
      icon: '📅',
      tag: 'Schedule',
      title: 'Court Calendar',
      headline: 'Never miss a court\ndate again.',
      desc: 'Sync all your court dates, filing deadlines, and client meetings in one place. Get WhatsApp reminders before every appearance. Because that\'s how Kenya works.',
      bullets: ['Court date tracking', 'Filing deadline alerts', 'WhatsApp reminders', 'Google Calendar sync'],
    },
    {
      icon: '🔗',
      tag: 'Connect',
      title: 'Integrations',
      headline: 'Connect your entire\nlegal stack.',
      desc: 'Jurion connects with the tools you already use. M-Pesa for payments, Google Calendar for scheduling, WhatsApp for notifications, and more integrations coming.',
      bullets: ['M-Pesa STK Push', 'Google Calendar', 'WhatsApp Business API', 'More coming soon'],
    },
  ]

  const portalFeatures = [
    {
      icon: '🔒',
      tag: 'Security',
      title: 'Secure Document Access',
      headline: 'Clients access their\ndocs securely, anytime.',
      desc: 'Give clients a secure portal to access their case documents, court filings, and correspondence. No more sending sensitive documents over WhatsApp.',
      bullets: ['Encrypted document storage', 'Granular access controls', 'Document version history', 'Download & e-sign support'],
    },
    {
      icon: '📢',
      tag: 'Updates',
      title: 'Real-time Updates',
      headline: 'Clients always know\nwhat\'s happening.',
      desc: 'Automatic notifications keep clients informed at every milestone — case filed, hearing scheduled, judgment delivered. Reduce the "any updates?" calls.',
      bullets: ['Milestone notifications', 'WhatsApp & email alerts', 'Case progress timeline', 'Automated status reports'],
    },
    {
      icon: '💳',
      tag: 'Billing',
      title: 'Invoice Management',
      headline: 'Clients pay invoices\ndirectly via M-Pesa.',
      desc: 'Clients view their invoices, payment history, and outstanding balance directly in the portal. Pay with M-Pesa in seconds. No chasing payments.',
      bullets: ['M-Pesa STK Push payments', 'Invoice history & receipts', 'Payment reminders', 'Partial payment support'],
    },
    {
      icon: '💬',
      tag: 'Communication',
      title: 'Communication Hub',
      headline: 'Secure messaging with\nfull audit trails.',
      desc: 'A secure messaging platform between lawyer and client. Every message is logged, timestamped, and archived. Professional, compliant, and far better than WhatsApp.',
      bullets: ['End-to-end encrypted messages', 'Full message audit trail', 'File attachment support', 'LSK compliance ready'],
    },
  ]

  const TabPanel = ({
    features, active, setActive, accent = '#c9a84c'
  }: {
    features: typeof researchFeatures
    active: number
    setActive: (i: number) => void
    accent?: string
  }) => (
    <div>
      {/* Tabs */}
      <div className="flex gap-0 border-b border-white/5 mb-14 overflow-x-auto">
        {features.map((f, i) => (
          <button
            key={i}
            onClick={() => setActive(i)}
            className="flex flex-col items-start gap-1 pr-10 pb-4 mr-6 border-b-2 text-left transition-all whitespace-nowrap"
            style={{
              borderBottomColor: active === i ? accent : 'transparent',
              color: active === i ? '#e8e8ec' : 'rgba(255,255,255,0.25)',
              marginBottom: '-1px',
            }}
          >
            <span className="text-[10px] uppercase tracking-widest font-semibold" style={{ color: accent }}>
              {f.tag}
            </span>
            <span className="text-sm">{f.title}</span>
          </button>
        ))}
      </div>

      {/* Panel */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-start">
        <div>
          <div className="text-3xl mb-5">{features[active].icon}</div>
          <h3 className="font-serif font-light text-[clamp(2rem,3.5vw,3rem)] leading-tight tracking-tight text-[#e8e8ec] mb-5 whitespace-pre-line">
            {features[active].headline}
          </h3>
          <p className="text-white/40 text-base leading-relaxed mb-8">
            {features[active].desc}
          </p>
          <ul className="flex flex-col gap-3 mb-8">
            {features[active].bullets.map((b, i) => (
              <li key={i} className="flex items-center gap-3 text-sm text-white/50">
                <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: accent }} />
                {b}
              </li>
            ))}
          </ul>
          <Link href="/register"
            className="inline-block font-semibold px-6 py-3 rounded-lg text-sm transition-opacity hover:opacity-85"
            style={{ background: accent, color: '#08080a' }}>
            Get started →
          </Link>
        </div>

        {/* Visual card */}
        <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden hidden md:block">
          <div className="flex gap-2 px-4 py-3 bg-[#0c0c10] border-b border-white/5">
            {[0,1,2].map(d => <div key={d} className="w-3 h-3 rounded-full bg-white/8" />)}
          </div>
          <div className="p-6">
            <div className="text-xs uppercase tracking-widest mb-4" style={{ color: accent }}>
              {features[active].tag}  ·  {features[active].title}
            </div>
            <div className="flex flex-col gap-3">
              {features[active].bullets.map((b, i) => (
                <div key={i} className="flex items-center gap-3 bg-[#14141a] border border-white/5 rounded-xl px-4 py-3">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: accent, opacity: 1 - i * 0.2 }} />
                  <span className="text-sm text-white/50">{b}</span>
                  <div className="ml-auto w-2 h-2 rounded-full bg-emerald-400/40" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#08080a] text-[#e8e8ec] font-sans">

      {/* Nav */}
      <nav className="sticky top-0 z-50 flex items-center justify-between px-12 py-5 border-b border-white/5 bg-[#08080a]/90 backdrop-blur-md">
        <Link href="/" className="font-serif text-2xl font-light tracking-tight">
          <span className="text-[#c9a84c]">J</span>urion
        </Link>
        <div className="hidden md:flex items-center gap-8 text-sm text-white/35">
          <Link href="#research" className="hover:text-white transition-colors">Research</Link>
          <Link href="#case-management" className="hover:text-white transition-colors">Case Management</Link>
          <Link href="#client-portal" className="hover:text-white transition-colors">Client Portal</Link>
          <Link href="#pricing" className="hover:text-white transition-colors">Pricing</Link>
        </div>
        <div className="flex items-center gap-5">
          <Link href="/login" className="text-sm text-white/35 hover:text-white transition-colors">Sign in</Link>
          <Link href="/register" className="text-sm font-semibold bg-[#e8e8ec] text-[#08080a] px-4 py-2 rounded-lg hover:opacity-85 transition-opacity">
            Start free →
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-12 pt-28 pb-20">
        <div className="text-[10px] font-semibold uppercase tracking-widest text-[#c9a84c] mb-8">
          AI Legal Research · Case Management · Client Portal · Kenya
        </div>
        <h1 className="font-serif font-light leading-[0.93] tracking-tight mb-10">
          <span className="block text-[clamp(4.5rem,10vw,8.5rem)] text-[#e8e8ec]">Legal</span>
          <span className="block text-[clamp(4.5rem,10vw,8.5rem)] text-[#e8e8ec] pl-14">Research</span>
          <span className="block text-[clamp(4.5rem,10vw,8.5rem)] text-[#c9a84c] italic pl-28">for Kenya</span>
        </h1>
        <p className="text-white/35 text-lg leading-relaxed max-w-lg mb-10">
          The complete legal platform for Kenyan advocates. AI research, case management, client portal, and M-Pesa billing — in one place.
        </p>
        <div className="flex items-center gap-4 mb-4">
          <Link href="/register" className="bg-[#e8e8ec] text-[#08080a] font-semibold px-7 py-3 rounded-lg text-sm hover:opacity-85 transition-opacity">
            Start researching free
          </Link>
          <Link href="/login" className="text-white/35 border border-white/10 px-7 py-3 rounded-lg text-sm hover:border-white/25 hover:text-white transition-all">
            Sign in
          </Link>
        </div>
        <p className="text-xs text-white/20">No credit card · 20 free searches</p>
      </section>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 border-t border-b border-white/5">
        {STATS.map((s, i) => (
          <div key={i} className="px-12 py-8 border-r border-white/5 last:border-r-0">
            <div className="font-serif text-4xl font-light text-[#e8e8ec] mb-1">{s.value}</div>
            <div className="text-[10px] uppercase tracking-widest text-white/20">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Courts ticker */}
      <div className="py-5 border-b border-white/5 bg-[#0c0c0f] overflow-hidden">
        <div className="text-center text-[10px] uppercase tracking-widest text-white/15 mb-3">All courts covered</div>
        <div className="overflow-hidden">
          <div className="flex whitespace-nowrap" style={{ transform: `translateX(-${scrollPos}px)` }}>
            {[...COURTS,...COURTS,...COURTS,...COURTS].map((c, i) => (
              <span key={i} className="inline-flex items-center gap-2 px-10 text-sm text-white/20">
                <span className="w-1 h-1 bg-[#c9a84c] rounded-full" />
                {c}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* ── SECTION 1: AI RESEARCH ── */}
      <section id="research" className="max-w-6xl mx-auto px-12 py-24">
        <div className="mb-14">
          <div className="text-[10px] uppercase tracking-widest text-[#c9a84c] mb-3">Case Research</div>
          <h2 className="font-serif font-light text-[clamp(2.5rem,5vw,4rem)] leading-tight tracking-tight text-[#e8e8ec] mb-4">
            AI research tools built<br />for Kenyan law
          </h2>
          <p className="text-white/35 text-base max-w-xl">
            Go beyond simple keyword search. Understand judicial behavior, trace statute interpretation, and map the full chain of legal precedent.
          </p>
        </div>
        <TabPanel features={researchFeatures} active={activeResearch} setActive={setActiveResearch} accent="#c9a84c" />
      </section>

      {/* Divider */}
      <div className="border-t border-white/5 bg-[#0c0c0f] py-16 px-12 text-center">
        <blockquote className="font-serif font-light italic text-[clamp(1.5rem,3vw,2.4rem)] text-[#e8e8ec] leading-snug mb-3 max-w-3xl mx-auto">
          "Research that used to take 3 hours now takes 3 minutes."
        </blockquote>
        <cite className="text-sm text-white/20 not-italic">— Kenyan Advocate, Nairobi</cite>
      </div>

      {/* ── SECTION 2: CASE MANAGEMENT ── */}
      <section id="case-management" className="max-w-6xl mx-auto px-12 py-24">
        <div className="mb-14">
          <div className="text-[10px] uppercase tracking-widest text-[#4caf7d] mb-3">Case Management</div>
          <h2 className="font-serif font-light text-[clamp(2.5rem,5vw,4rem)] leading-tight tracking-tight text-[#e8e8ec] mb-4">
            Run your entire practice<br />from one platform
          </h2>
          <p className="text-white/35 text-base max-w-xl">
            AI workflows, financial tracking, client management, court calendar, and integrations with the tools you already use.
          </p>
        </div>

        {/* Module grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-16">
          {caseModules.map((m, i) => (
            <div
              key={i}
              onClick={() => setActiveCaseTab(i)}
              className={`rounded-2xl p-6 border cursor-pointer transition-all ${
                activeCaseTab === i
                  ? 'bg-[#0f1a12] border-[#4caf7d]/30'
                  : 'bg-[#0f0f14] border-white/5 hover:border-white/12'
              }`}
            >
              <div className="text-2xl mb-4">{m.icon}</div>
              <div className="text-[10px] uppercase tracking-widest text-[#4caf7d] mb-1">{m.tag}</div>
              <div className="text-sm font-medium text-white/70 mb-2">{m.title}</div>
              <p className="text-xs text-white/30 leading-relaxed line-clamp-2">{m.desc}</p>
            </div>
          ))}
        </div>

        {/* Active module detail */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-start bg-[#0f0f14] border border-white/5 rounded-2xl p-10">
          <div>
            <div className="text-3xl mb-4">{caseModules[activeCaseTab].icon}</div>
            <h3 className="font-serif font-light text-3xl text-[#e8e8ec] mb-4 whitespace-pre-line leading-tight">
              {caseModules[activeCaseTab].headline}
            </h3>
            <p className="text-white/40 text-sm leading-relaxed mb-6">
              {caseModules[activeCaseTab].desc}
            </p>
            <ul className="flex flex-col gap-2.5 mb-8">
              {caseModules[activeCaseTab].bullets.map((b, i) => (
                <li key={i} className="flex items-center gap-3 text-sm text-white/50">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4caf7d] flex-shrink-0" />
                  {b}
                </li>
              ))}
            </ul>
            <Link href="/register" className="inline-block bg-[#4caf7d] text-[#08080a] font-semibold px-6 py-3 rounded-lg text-sm hover:opacity-85 transition-opacity">
              Get started →
            </Link>
          </div>
          <div className="bg-[#14141a] border border-white/5 rounded-xl p-6 hidden md:block">
            <div className="text-[10px] uppercase tracking-widest text-[#4caf7d] mb-4">
              {caseModules[activeCaseTab].tag} · {caseModules[activeCaseTab].title}
            </div>
            <div className="flex flex-col gap-3">
              {caseModules[activeCaseTab].bullets.map((b, i) => (
                <div key={i} className="flex items-center gap-3 bg-[#0f0f14] border border-white/5 rounded-xl px-4 py-3">
                  <div className="w-2 h-2 rounded-full bg-[#4caf7d] flex-shrink-0" style={{ opacity: 1 - i * 0.18 }} />
                  <span className="text-xs text-white/45">{b}</span>
                  <div className="ml-auto w-2 h-2 rounded-full bg-[#c9a84c]/40" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── SECTION 3: CLIENT PORTAL ── */}
      <section id="client-portal" className="border-t border-white/5">
        <div className="max-w-6xl mx-auto px-12 py-24">
          <div className="mb-14">
            <div className="text-[10px] uppercase tracking-widest text-blue-400 mb-3">Client Portal</div>
            <h2 className="font-serif font-light text-[clamp(2.5rem,5vw,4rem)] leading-tight tracking-tight text-[#e8e8ec] mb-4">
              Give clients a professional<br />experience they trust
            </h2>
            <p className="text-white/35 text-base max-w-xl">
              A secure portal where clients access documents, track case progress, pay invoices via M-Pesa, and message you — all without using WhatsApp.
            </p>
          </div>

          {/* Portal feature cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-16">
            {portalFeatures.map((f, i) => (
              <div
                key={i}
                onClick={() => setActivePortal(i)}
                className={`rounded-2xl p-6 border cursor-pointer transition-all ${
                  activePortal === i
                    ? 'bg-[#0a0e1a] border-blue-500/30'
                    : 'bg-[#0f0f14] border-white/5 hover:border-white/12'
                }`}
              >
                <div className="flex items-start gap-4">
                  <div className="text-2xl flex-shrink-0">{f.icon}</div>
                  <div>
                    <div className="text-[10px] uppercase tracking-widest text-blue-400 mb-1">{f.tag}</div>
                    <div className="text-sm font-medium text-white/70 mb-2">{f.title}</div>
                    <p className="text-xs text-white/30 leading-relaxed">{f.desc}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Active portal detail */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-start bg-[#0f0f14] border border-white/5 rounded-2xl p-10">
            <div>
              <div className="text-3xl mb-4">{portalFeatures[activePortal].icon}</div>
              <h3 className="font-serif font-light text-3xl text-[#e8e8ec] mb-4 whitespace-pre-line leading-tight">
                {portalFeatures[activePortal].headline}
              </h3>
              <p className="text-white/40 text-sm leading-relaxed mb-6">
                {portalFeatures[activePortal].desc}
              </p>
              <ul className="flex flex-col gap-2.5 mb-8">
                {portalFeatures[activePortal].bullets.map((b, i) => (
                  <li key={i} className="flex items-center gap-3 text-sm text-white/50">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 flex-shrink-0" />
                    {b}
                  </li>
                ))}
              </ul>
              <Link href="/register" className="inline-block bg-blue-500 text-white font-semibold px-6 py-3 rounded-lg text-sm hover:opacity-85 transition-opacity">
                Get started →
              </Link>
            </div>
            <div className="bg-[#14141a] border border-white/5 rounded-xl p-6 hidden md:block">
              <div className="text-[10px] uppercase tracking-widest text-blue-400 mb-4">
                {portalFeatures[activePortal].tag} · {portalFeatures[activePortal].title}
              </div>
              <div className="flex flex-col gap-3">
                {portalFeatures[activePortal].bullets.map((b, i) => (
                  <div key={i} className="flex items-center gap-3 bg-[#0f0f14] border border-white/5 rounded-xl px-4 py-3">
                    <div className="w-2 h-2 rounded-full bg-blue-400 flex-shrink-0" style={{ opacity: 1 - i * 0.18 }} />
                    <span className="text-xs text-white/45">{b}</span>
                    <div className="ml-auto w-2 h-2 rounded-full bg-[#c9a84c]/40" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── PRICING ── */}
      <section id="pricing" className="border-t border-white/5 max-w-6xl mx-auto px-12 py-24">
        <div className="mb-14">
          <h2 className="font-serif font-light leading-[0.93] tracking-tight mb-4">
            <span className="block text-[clamp(3rem,6vw,5.5rem)] text-[#e8e8ec]">Simple</span>
            <span className="block text-[clamp(3rem,6vw,5.5rem)] text-[#c9a84c] italic pl-8">pricing</span>
          </h2>
          <p className="text-white/25 text-sm">Start free. Upgrade when you're ready.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/5 border border-white/5 rounded-2xl overflow-hidden">
          {[
            {
              name: 'Student', price: '500', note: 'Per month',
              color: 'text-[#c9a84c]',
              items: ['50 AI searches/month', 'All 8 courts', 'Citation links', 'Case summaries', 'Judicial profiles'],
              cta: 'Start free', featured: false,
            },
            {
              name: 'Advocate', price: '2,500', note: 'Per month',
              color: 'text-[#4caf7d]',
              items: ['Unlimited AI research', 'Judicial pattern recognition', 'Precedent mapping', 'Full case management', 'Client portal', 'M-Pesa billing', 'WhatsApp reminders'],
              cta: 'Start free trial', featured: true,
            },
            {
              name: 'Firm', price: '8,000', note: 'Per month · up to 5 lawyers',
              color: 'text-blue-400',
              items: ['Everything in Advocate', 'Firm dashboard', 'Multi-lawyer matters', 'Client portal branding', 'Team billing', 'Priority support'],
              cta: 'Contact us', featured: false,
            },
          ].map((p) => (
            <div key={p.name} className={`relative flex flex-col gap-5 p-10 ${p.featured ? 'bg-[#0f0f18]' : 'bg-[#0c0c0f]'}`}>
              {p.featured && (
                <div className="absolute top-5 right-5 text-[10px] uppercase tracking-widest font-semibold text-[#c9a84c] border border-[#c9a84c]/30 bg-[#c9a84c]/8 px-2 py-1 rounded-full">
                  Most popular
                </div>
              )}
              <div className={`text-xs uppercase tracking-widest ${p.color}`}>{p.name}</div>
              <div className="font-serif font-light text-5xl text-[#e8e8ec] leading-none">
                <span className="text-base text-white/20">KES </span>{p.price}
              </div>
              <div className="text-xs text-white/20 -mt-3">{p.note}</div>
              <ul className="flex flex-col gap-2 flex-1">
                {p.items.map((item) => (
                  <li key={item} className="flex gap-2 text-sm text-white/35">
                    <span className={p.color}>✓</span> {item}
                  </li>
                ))}
              </ul>
              <Link href="/register"
                className={`block text-center text-sm font-semibold py-3 rounded-lg transition-opacity hover:opacity-85 ${
                  p.featured ? 'bg-[#e8e8ec] text-[#08080a]' : 'border border-white/10 text-white/40 hover:border-white/20 hover:text-white/70'
                }`}
              >
                {p.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-white/5 py-32 px-12 text-center"
        style={{ background: 'radial-gradient(ellipse at 50% 100%, #1a140a 0%, #08080a 60%)' }}>
        <h2 className="font-serif font-light leading-[0.93] tracking-tight mb-6">
          <span className="block text-[clamp(3.5rem,8vw,7rem)] text-[#e8e8ec]">No need</span>
          <span className="block text-[clamp(3.5rem,8vw,7rem)] text-[#e8e8ec] pl-16">to wait.</span>
        </h2>
        <p className="text-white/25 mb-10">Built for Kenyan advocates, by Kenyans.</p>
        <div className="flex gap-4 justify-center">
          <Link href="/register" className="bg-[#e8e8ec] text-[#08080a] font-semibold px-8 py-3 rounded-lg text-sm hover:opacity-85 transition-opacity">
            Start researching free
          </Link>
          <Link href="/login" className="border border-white/10 text-white/35 px-8 py-3 rounded-lg text-sm hover:border-white/25 hover:text-white transition-all">
            Sign in
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/5 px-12 pt-16 pb-8">
        <div className="flex justify-between mb-14 flex-wrap gap-10">
          <div>
            <div className="font-serif text-xl font-light mb-2"><span className="text-[#c9a84c]">J</span>urion</div>
            <p className="text-xs text-white/20">AI Legal Research for Kenya</p>
          </div>
          <div className="flex gap-14 flex-wrap">
            {[
              { title: 'Product', links: [['AI Research', '/research'], ['Case Management', '/dashboard'], ['Client Portal', '/portal'], ['Pricing', '#pricing']] },
              { title: 'Research', links: [['Judicial Profiles', '/research'], ['Precedent Map', '/research'], ['Statute Connections', '/research']] },
              { title: 'Company', links: [['About', '/about'], ['Contact', '/contact'], ['Privacy', '/privacy'], ['Terms', '/terms']] },
            ].map((col) => (
              <div key={col.title} className="flex flex-col gap-3">
                <div className="text-[10px] uppercase tracking-widest text-white/20 font-semibold mb-1">{col.title}</div>
                {col.links.map(([label, href]) => (
                  <Link key={label} href={href} className="text-xs text-white/25 hover:text-white/60 transition-colors">{label}</Link>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="flex justify-between pt-6 border-t border-white/5 text-xs text-white/15">
          <span>© 2026 Jurion · Nakuru, Kenya</span>
          <span>Built for Kenyan advocates</span>
        </div>
      </footer>
    </div>
  )
}
