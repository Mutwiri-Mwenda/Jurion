'use client'
import Link from 'next/link'

const PRO_FEATURES = [
  'Everything in Starter',
  'Unlimited matters & clients',
  'Court calendar & deadlines',
  'Client portal access',
  'Workflow automation',
  'Priority support',
  'gpt-4o model — highest quality AI',
  '50 AI messages/day · 250 sessions/month',
]

const STARTER_FEATURES = [
  'Unlimited AI research',
  'Up to 10 matters & clients',
  'AI document drafting',
  'Invoice & M-Pesa payments',
  'gpt-4o-mini AI model',
  '20 AI messages/day · 100 sessions/month',
]

interface Props {
  onClose: () => void
  message?: string
}

export default function UpgradeModal({ onClose, message }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl bg-[#0f0f14] border border-white/10 rounded-2xl p-6 shadow-2xl">

        <button onClick={onClose}
          className="absolute top-4 right-4 text-white/25 hover:text-white/60 transition-colors text-xl leading-none">
          ×
        </button>

        <div className="text-center mb-6">
          <div className="text-[10px] uppercase tracking-widest text-[#c9a84c] mb-2">Plan Limit Reached</div>
          <h2 className="font-serif font-light text-2xl text-[#e8e8ec] mb-1">
            {message ?? "You've reached your free plan limit"}
          </h2>
          <p className="text-sm text-white/30">Upgrade to keep working without interruption</p>
        </div>

        {/* Plans — Pro first (recommended) */}
        <div className="grid grid-cols-2 gap-4 mb-5">

          {/* Pro */}
          <div className="relative bg-[#0a0a0d] border border-[#c9a84c]/35 rounded-xl p-5 flex flex-col">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#c9a84c] text-[#08080a] text-[9px] font-bold uppercase tracking-widest px-3 py-1 rounded-full whitespace-nowrap">
              Recommended
            </div>
            <div className="mb-1">
              <div className="text-[9px] uppercase tracking-widest text-[#c9a84c]">Pro</div>
              <div className="font-serif text-2xl font-light text-[#e8e8ec] mt-0.5">
                KES 5,000 <span className="text-sm text-white/25 font-sans font-normal">/mo</span>
              </div>
            </div>
            <div className="space-y-1.5 my-4 flex-1">
              {PRO_FEATURES.map(f => (
                <div key={f} className="flex items-start gap-2">
                  <span className="text-[#c9a84c] text-xs mt-0.5 flex-shrink-0">✓</span>
                  <span className="text-xs text-white/45">{f}</span>
                </div>
              ))}
            </div>
            <Link href="/billing" onClick={onClose}
              className="block w-full text-center bg-[#c9a84c] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity">
              Upgrade to Pro
            </Link>
          </div>

          {/* Starter */}
          <div className="bg-[#0a0a0d] border border-white/8 rounded-xl p-5 flex flex-col">
            <div className="mb-1">
              <div className="text-[9px] uppercase tracking-widest text-white/30">Starter</div>
              <div className="font-serif text-2xl font-light text-[#e8e8ec] mt-0.5">
                KES 3,000 <span className="text-sm text-white/25 font-sans font-normal">/mo</span>
              </div>
            </div>
            <div className="space-y-1.5 my-4 flex-1">
              {STARTER_FEATURES.map(f => (
                <div key={f} className="flex items-start gap-2">
                  <span className="text-[#c9a84c] text-xs mt-0.5 flex-shrink-0">✓</span>
                  <span className="text-xs text-white/45">{f}</span>
                </div>
              ))}
            </div>
            <Link href="/billing" onClick={onClose}
              className="block w-full text-center bg-[#e8e8ec] text-[#08080a] font-semibold py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity">
              Upgrade to Starter
            </Link>
          </div>
        </div>

        <p className="text-center text-xs text-white/20">
          Accepts M-Pesa · Visa · Mastercard · Secured by Paystack
        </p>
      </div>
    </div>
  )
}
