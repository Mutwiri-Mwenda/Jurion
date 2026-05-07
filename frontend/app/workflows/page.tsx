'use client'
import { useState } from 'react'
import Sidebar from '@/components/Sidebar'
import UpgradeModal from '@/components/UpgradeModal'
import { useAuth } from '@/lib/auth'

const WORKFLOW_TEMPLATES = [
  { id: '1', name: 'New Matter Onboarding', desc: 'Auto-send client welcome email, create folder structure, schedule initial meeting', triggers: 'On: New matter created', steps: 4, active: true, color: 'text-[#c9a84c] bg-[#c9a84c]/8 border-[#c9a84c]/15' },
  { id: '2', name: 'Court Date Reminder', desc: 'Send WhatsApp reminder to client 3 days and 1 day before every hearing', triggers: 'On: 3 days before event', steps: 2, active: true, color: 'text-blue-400 bg-blue-400/8 border-blue-400/15' },
  { id: '3', name: 'Invoice Overdue Alert', desc: 'Automatically send payment reminder when invoice is 7 days overdue', triggers: 'On: Invoice overdue 7 days', steps: 3, active: false, color: 'text-red-400 bg-red-400/8 border-red-400/15' },
  { id: '4', name: 'Case Closed Summary', desc: 'Generate AI summary of the matter and send final report to client', triggers: 'On: Matter closed', steps: 5, active: false, color: 'text-purple-400 bg-purple-400/8 border-purple-400/15' },
  { id: '5', name: 'Document Auto-Share', desc: 'When a new document is added to a matter, notify client via portal', triggers: 'On: Document uploaded', steps: 2, active: true, color: 'text-emerald-400 bg-emerald-400/8 border-emerald-400/15' },
]

const AI_TOOLS = [
  { icon: '📝', title: 'Draft Letter', desc: 'Generate a professional legal letter from a short prompt', tag: 'Document AI', color: 'border-[#c9a84c]/20 hover:border-[#c9a84c]/40' },
  { icon: '📋', title: 'Matter Summary', desc: 'Create a concise AI summary of any matter from notes and documents', tag: 'Summarisation', color: 'border-blue-400/20 hover:border-blue-400/40' },
  { icon: '📅', title: 'Deadline Calculator', desc: 'Calculate all filing deadlines from a given court date and jurisdiction', tag: 'Automation', color: 'border-purple-400/20 hover:border-purple-400/40' },
  { icon: '⚖', title: 'Case Risk Scorer', desc: 'Get an AI risk assessment of a matter based on similar Kenyan cases', tag: 'AI Research', color: 'border-red-400/20 hover:border-red-400/40' },
  { icon: '📧', title: 'Client Update Email', desc: 'Auto-draft a client update email from recent matter activity', tag: 'Communication', color: 'border-emerald-400/20 hover:border-emerald-400/40' },
  { icon: '🔍', title: 'Opposing Party Search', desc: 'Research litigation history of any opposing party in Kenya courts', tag: 'Intelligence', color: 'border-indigo-400/20 hover:border-indigo-400/40' },
]

const RUN_LOG = [
  { workflow: 'Court Date Reminder', trigger: 'Kamau v Equity — 3 days', status: 'success', time: '2026-03-05 08:00', output: 'WhatsApp sent to John Kamau' },
  { workflow: 'New Matter Onboarding', trigger: 'JUR-004 created', status: 'success', time: '2026-03-01 14:32', output: 'Welcome email sent to Grace Njeri' },
  { workflow: 'Document Auto-Share', trigger: 'Witness statement uploaded', status: 'success', time: '2026-02-28 16:10', output: 'Portal notification sent' },
  { workflow: 'Invoice Overdue Alert', trigger: 'INV-001 overdue', status: 'skipped', time: '2026-02-27 09:00', output: 'Workflow inactive' },
]

export default function WorkflowsPage() {
  const { user } = useAuth()

  if (user && user.plan !== 'pro') {
    return (
      <div className="flex h-screen overflow-hidden bg-[#08080a]">
        <Sidebar active="AI Workflows" />
        <main className="flex-1 flex items-center justify-center">
          <UpgradeModal onClose={() => {}} message="AI Workflow automation is a Pro feature." />
        </main>
      </div>
    )
  }

  const [tab, setTab]           = useState<'workflows'|'tools'|'log'>('workflows')
  const [showNew, setShowNew]   = useState(false)
  const [activeWorkflow, setActiveWorkflow] = useState<string | null>(null)
  const [activeTool, setActiveTool] = useState<number | null>(null)
  const [prompt, setPrompt]     = useState('')
  const [result, setResult]     = useState('')
  const [running, setRunning]   = useState(false)

  const runTool = async () => {
    if (!prompt.trim()) return
    setRunning(true)
    await new Promise(r => setTimeout(r, 1500))
    setResult(`[AI Output for "${prompt}"]\n\nThis feature will generate a full AI response using your practice context and Kenyan legal knowledge. Available on the Advocate plan.`)
    setRunning(false)
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="AI Workflows" />
      <main className="flex-1 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="flex items-center justify-between px-8 py-6 border-b border-white/5 flex-shrink-0">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/20 mb-1">Advanced</div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">AI Workflows</h1>
          </div>
          {tab === 'workflows' && (
            <button onClick={() => setShowNew(true)}
              className="bg-[#e8e8ec] text-[#08080a] font-semibold px-4 py-2 rounded-lg text-sm hover:opacity-85 transition-opacity">
              + New workflow
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 px-8 py-3 border-b border-white/5 flex-shrink-0">
          {[
            { id: 'workflows', label: 'Automations', count: WORKFLOW_TEMPLATES.filter(w => w.active).length },
            { id: 'tools', label: 'AI Tools', count: AI_TOOLS.length },
            { id: 'log', label: 'Run Log', count: null },
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-all ${
                tab === t.id ? 'bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/20' : 'text-white/30 hover:text-white/60 hover:bg-white/4'
              }`}
            >
              {t.label}
              {t.count !== null && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${tab === t.id ? 'bg-[#c9a84c]/20 text-[#c9a84c]' : 'bg-white/8 text-white/30'}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-6">

          {/* ── WORKFLOWS ── */}
          {tab === 'workflows' && (
            <div className="max-w-4xl">
              <div className="grid grid-cols-3 gap-3 mb-6">
                {[
                  { label: 'Active workflows', value: WORKFLOW_TEMPLATES.filter(w => w.active).length, color: 'text-emerald-400', bg: 'bg-emerald-400/8 border-emerald-400/15' },
                  { label: 'Runs this month',  value: 24, color: 'text-[#c9a84c]', bg: 'bg-[#c9a84c]/8 border-[#c9a84c]/15' },
                  { label: 'Time saved (est.)', value: '4.2h', color: 'text-blue-400', bg: 'bg-blue-400/8 border-blue-400/15' },
                ].map(s => (
                  <div key={s.label} className={`border rounded-2xl px-5 py-4 ${s.bg}`}>
                    <div className={`font-serif text-3xl font-light mb-1 ${s.color}`}>{s.value}</div>
                    <div className="text-xs text-white/25">{s.label}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-3">
                {WORKFLOW_TEMPLATES.map(w => (
                  <div key={w.id}
                    onClick={() => setActiveWorkflow(activeWorkflow === w.id ? null : w.id)}
                    className={`bg-[#0f0f14] border rounded-2xl p-5 cursor-pointer transition-all ${
                      activeWorkflow === w.id ? 'border-[#c9a84c]/25 bg-[#c9a84c]/4' : 'border-white/5 hover:border-white/12'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className={`text-[10px] uppercase tracking-widest font-semibold px-2.5 py-1 rounded-lg border ${w.color}`}>
                          {w.steps} steps
                        </div>
                        <div>
                          <div className="text-sm font-medium text-white/70">{w.name}</div>
                          <div className="text-xs text-white/30 mt-0.5">{w.triggers}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full border ${w.active ? 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20' : 'bg-white/5 text-white/25 border-white/10'}`}>
                          {w.active ? 'Active' : 'Inactive'}
                        </span>
                        <button
                          onClick={e => e.stopPropagation()}
                          className={`w-10 h-5 rounded-full transition-all flex items-center px-0.5 ${w.active ? 'bg-emerald-400' : 'bg-white/15'}`}
                        >
                          <div className={`w-4 h-4 rounded-full bg-white transition-transform ${w.active ? 'translate-x-5' : 'translate-x-0'}`} />
                        </button>
                      </div>
                    </div>
                    {activeWorkflow === w.id && (
                      <div className="mt-4 pt-4 border-t border-white/5">
                        <p className="text-sm text-white/40 mb-4">{w.desc}</p>
                        <div className="flex gap-3">
                          <button className="text-xs text-[#c9a84c] border border-[#c9a84c]/20 px-4 py-2 rounded-lg hover:bg-[#c9a84c]/8 transition-all">Edit workflow</button>
                          <button className="text-xs text-white/35 border border-white/8 px-4 py-2 rounded-lg hover:border-white/15 hover:text-white/55 transition-all">Test run</button>
                          <button className="text-xs text-red-400/60 border border-red-400/15 px-4 py-2 rounded-lg hover:bg-red-400/8 transition-all ml-auto">Delete</button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── AI TOOLS ── */}
          {tab === 'tools' && (
            <div className="max-w-4xl">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
                {AI_TOOLS.map((tool, i) => (
                  <div key={i}
                    onClick={() => setActiveTool(activeTool === i ? null : i)}
                    className={`bg-[#0f0f14] border rounded-2xl p-5 cursor-pointer transition-all ${
                      activeTool === i ? 'border-[#c9a84c]/30 bg-[#c9a84c]/4' : `border-white/5 ${tool.color}`
                    }`}
                  >
                    <div className="text-2xl mb-3">{tool.icon}</div>
                    <div className="text-[10px] uppercase tracking-widest text-[#c9a84c] mb-1">{tool.tag}</div>
                    <div className="text-sm font-medium text-white/70 mb-1.5">{tool.title}</div>
                    <p className="text-xs text-white/30 leading-relaxed">{tool.desc}</p>
                  </div>
                ))}
              </div>

              {activeTool !== null && (
                <div className="bg-[#0f0f14] border border-[#c9a84c]/20 rounded-2xl p-6">
                  <div className="flex items-center gap-3 mb-5">
                    <div className="text-2xl">{AI_TOOLS[activeTool].icon}</div>
                    <div>
                      <div className="text-sm font-medium text-white/70">{AI_TOOLS[activeTool].title}</div>
                      <div className="text-xs text-white/30">{AI_TOOLS[activeTool].desc}</div>
                    </div>
                  </div>
                  <textarea value={prompt} onChange={e => setPrompt(e.target.value)}
                    placeholder={`Describe what you need...`} rows={3}
                    className="w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-3 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors resize-none mb-3"
                  />
                  <button onClick={runTool} disabled={!prompt.trim() || running}
                    className="bg-[#c9a84c] text-[#08080a] font-semibold px-6 py-2.5 rounded-xl text-sm hover:opacity-85 transition-opacity disabled:opacity-40">
                    {running ? 'Running...' : 'Run AI tool →'}
                  </button>
                  {result && (
                    <div className="mt-4 bg-[#14141a] border border-white/5 rounded-xl p-4 text-sm text-white/50 whitespace-pre-wrap">{result}</div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── RUN LOG ── */}
          {tab === 'log' && (
            <div className="max-w-4xl">
              <div className="text-xs text-white/25 mb-4">{RUN_LOG.length} recent runs</div>
              <div className="bg-[#0f0f14] border border-white/5 rounded-2xl overflow-hidden">
                <div className="grid grid-cols-[1fr_1fr_80px_100px] gap-4 px-5 py-3 border-b border-white/5 text-[9px] uppercase tracking-widest text-white/20">
                  <span>Workflow</span><span>Output</span><span>Status</span><span>Time</span>
                </div>
                {RUN_LOG.map((log, i) => (
                  <div key={i} className={`grid grid-cols-[1fr_1fr_80px_100px] gap-4 px-5 py-4 items-center ${i < RUN_LOG.length - 1 ? 'border-b border-white/5' : ''}`}>
                    <div>
                      <div className="text-sm text-white/65">{log.workflow}</div>
                      <div className="text-[10px] text-white/25 mt-0.5">{log.trigger}</div>
                    </div>
                    <div className="text-xs text-white/40 truncate">{log.output}</div>
                    <span className={`text-[10px] px-2.5 py-1 rounded-full w-fit capitalize ${
                      log.status === 'success' ? 'bg-emerald-400/10 text-emerald-400 border border-emerald-400/20' : 'bg-white/5 text-white/25 border border-white/10'
                    }`}>{log.status}</span>
                    <span className="text-[10px] text-white/25">{log.time}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}