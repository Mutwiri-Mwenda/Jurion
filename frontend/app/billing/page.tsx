'use client'
import { useState, useEffect } from 'react'
import Sidebar from '@/components/Sidebar'
import { useAuth } from '@/lib/auth'
import api from '@/lib/api'

interface Plan {
  id: string
  name: string
  code: string
  amount: number
  interval: string
  description: string
}

interface Subscription {
  plan_name: string
  status: string
  current_period_end?: string
  limits: {
    max_matters: number
    max_clients: number
    max_queries: number
    has_calendar: boolean
    has_portal: boolean
    has_workflow: boolean
    ai_model: string
    ai_daily_messages: number
    ai_monthly_sessions: number
  }
}

const PLAN_FEATURES: Record<string, string[]> = {
  free: [
    '4 research queries per day',
    '1 matter · 1 client',
    'Basic AI research (gpt-4o-mini)',
    'Tasks & notes',
  ],
  starter: [
    'Unlimited AI research',
    'Up to 10 matters & clients',
    'AI document drafting',
    'Invoice & M-Pesa payments',
    'gpt-4o-mini model',
    '20 AI messages/day · 100 sessions/month',
  ],
  pro: [
    'Everything in Starter',
    'Unlimited matters & clients',
    'Court calendar & deadlines',
    'Client portal access',
    'Workflow automation',
    'gpt-4o model — highest quality',
    '50 AI messages/day · 250 sessions/month',
    'Priority support',
  ],
}

export default function BillingPage() {
  const { user } = useAuth()
  const [plans, setPlans]               = useState<Plan[]>([])
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [loading, setLoading]           = useState(true)
  const [upgrading, setUpgrading]       = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      api.get('/billing/plans').then(r => r.data.plans),
      api.get('/billing/subscription').then(r => r.data),
    ]).then(([p, s]) => {
      setPlans(p)
      setSubscription(s)
    }).catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const handleUpgrade = async (plan: Plan) => {
    if (!user?.email) return
    setUpgrading(plan.code)
    try {
      const res = await api.post('/billing/initialize', {
        plan_code: plan.code,
        email:     user.email,
      })
      window.location.href = res.data.authorization_url
    } catch (err) {
      console.error(err)
    } finally {
      setUpgrading(null)
    }
  }

  const handleCancel = async () => {
    if (!confirm('Cancel your subscription? You will be downgraded to the free plan.')) return
    await api.post('/billing/cancel')
    const s = await api.get('/billing/subscription').then(r => r.data)
    setSubscription(s)
  }

  const currentPlan = subscription?.plan_name || 'free'

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Billing" />
      <main className="flex-1 overflow-y-auto">

        <div className="px-8 py-6 border-b border-white/5">
          <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Account</div>
          <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Billing & Plans</h1>
        </div>

        <div className="px-8 py-8 max-w-4xl">

          {subscription && (
            <div className="bg-[#0f0f14] border border-white/5 rounded-2xl px-6 py-5 mb-8 flex items-center justify-between">
              <div>
                <div className="text-[9px] uppercase tracking-widest text-white/20 mb-1">Current plan</div>
                <div className="text-lg font-serif font-light text-[#e8e8ec] capitalize">{currentPlan}</div>
                {subscription.current_period_end && (
                  <div className="text-xs text-white/30 mt-0.5">
                    Renews {new Date(subscription.current_period_end).toLocaleDateString()}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-[10px] px-3 py-1 rounded-full border capitalize
                  ${currentPlan === 'pro'     ? 'bg-[#c9a84c]/10 text-[#c9a84c] border-[#c9a84c]/20' :
                    currentPlan === 'starter' ? 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20' :
                    'bg-white/5 text-white/30 border-white/10'}`}>
                  {currentPlan}
                </span>
                {currentPlan !== 'free' && (
                  <button onClick={handleCancel}
                    className="text-xs text-red-400/60 hover:text-red-400 transition-colors">
                    Cancel plan
                  </button>
                )}
              </div>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[1,2,3].map(i => <div key={i} className="h-80 bg-[#0f0f14] border border-white/5 rounded-2xl animate-pulse" />)}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans.map(plan => {
                const isCurrent = plan.name === currentPlan
                const isPro     = plan.name === 'pro'
                const features  = PLAN_FEATURES[plan.name] || []

                return (
                  <div key={plan.id}
                    className={`relative bg-[#0f0f14] border rounded-2xl p-6 flex flex-col
                      ${isPro ? 'border-[#c9a84c]/30' : 'border-white/5'}
                      ${isCurrent ? 'ring-1 ring-[#c9a84c]/20' : ''}`}>

                    {isPro && (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#c9a84c] text-[#08080a] text-[9px] font-bold uppercase tracking-widest px-3 py-1 rounded-full">
                        Most Popular
                      </div>
                    )}

                    <div className="mb-5">
                      <div className="text-[9px] uppercase tracking-widest text-white/20 mb-2 capitalize">{plan.name}</div>
                      <div className="flex items-baseline gap-1">
                        <span className="font-serif text-3xl font-light text-[#e8e8ec]">
                          {plan.amount === 0 ? 'Free' : `KES ${(plan.amount / 100).toLocaleString()}`}
                        </span>
                        {plan.amount > 0 && <span className="text-xs text-white/25">/month</span>}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2.5 mb-6 flex-1">
                      {features.map(f => (
                        <div key={f} className="flex items-start gap-2">
                          <span className="text-[#c9a84c] text-xs mt-0.5 flex-shrink-0">✓</span>
                          <span className="text-xs text-white/45">{f}</span>
                        </div>
                      ))}
                    </div>

                    {isCurrent ? (
                      <div className="w-full text-center py-2.5 rounded-xl text-xs text-white/25 border border-white/8">
                        Current plan
                      </div>
                    ) : plan.amount === 0 ? (
                      <div className="w-full text-center py-2.5 rounded-xl text-xs text-white/25 border border-white/8">
                        Free forever
                      </div>
                    ) : (
                      <button onClick={() => handleUpgrade(plan)}
                        disabled={upgrading === plan.code}
                        className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-all
                          ${isPro
                            ? 'bg-[#c9a84c] text-[#08080a] hover:opacity-85'
                            : 'bg-[#e8e8ec] text-[#08080a] hover:opacity-85'}
                          disabled:opacity-40`}>
                        {upgrading === plan.code ? 'Redirecting...' : `Upgrade to ${plan.name}`}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <div className="mt-6 flex items-center gap-2 text-xs text-white/20">
            <span>Accepts</span>
            <span className="border border-white/10 px-2 py-0.5 rounded text-white/30">M-Pesa</span>
            <span className="border border-white/10 px-2 py-0.5 rounded text-white/30">Visa</span>
            <span className="border border-white/10 px-2 py-0.5 rounded text-white/30">Mastercard</span>
            <span className="ml-2">· Secured by Paystack</span>
          </div>
        </div>
      </main>
    </div>
  )
}
