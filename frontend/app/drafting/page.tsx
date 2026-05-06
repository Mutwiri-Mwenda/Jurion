'use client'
import { useState, useEffect } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface Template { id: string; name: string; fields: string[] }
interface Matter { id: string; title: string }

const FIELD_LABELS: Record<string, string> = {
  client_name: 'Client Name', opponent_name: 'Opponent / Defendant Name',
  matter_description: 'Matter Description', amount_owed: 'Amount Owed (KES)',
  deadline_days: 'Deadline (days)', advocate_name: 'Advocate Name',
  firm_name: 'Law Firm Name', plaintiff_name: 'Plaintiff Name',
  defendant_name: 'Defendant Name', court_name: 'Court Name',
  cause_of_action: 'Cause of Action', facts: 'Background Facts',
  relief_sought: 'Relief / Orders Sought', deponent_name: 'Deponent Full Name',
  deponent_id: 'Deponent ID Number', deponent_address: 'Deponent Address',
  landlord_name: 'Landlord Name', tenant_name: 'Tenant Name',
  property_address: 'Property Address', tenancy_type: 'Tenancy Type',
  notice_period: 'Notice Period', reason: 'Reason for Notice',
  employer_name: 'Employer Name', employee_name: 'Employee Name',
  job_title: 'Job Title', salary: 'Gross Salary (KES)',
  start_date: 'Start Date', probation_period: 'Probation Period',
  party1_name: 'Party 1 Name', party2_name: 'Party 2 Name',
  dispute_description: 'Dispute Description', settlement_amount: 'Settlement Amount (KES)',
  payment_terms: 'Payment Terms', release_scope: 'Scope of Release',
  witness_name: 'Witness Full Name', witness_id: 'Witness ID Number',
  witness_occupation: 'Witness Occupation', case_reference: 'Case Reference',
  appellant_name: 'Appellant Name', respondent_name: 'Respondent Name',
  lower_court: 'Lower Court', case_number: 'Case Number',
  judgment_date: 'Judgment Date', grounds: 'Grounds of Appeal',
  notice_period_employment: 'Notice Period',
}

const TEMPLATE_ICONS: Record<string, string> = {
  demand_letter: '✉', plaint: '⚖', affidavit: '📋',
  notice_to_quit: '🏠', employment_contract: '💼',
  settlement_agreement: '🤝', witness_statement: '👤', grounds_of_appeal: '⬆',
}

export default function DraftingPage() {
  const [templates, setTemplates] = useState<Template[]>([])
  const [matters, setMatters]     = useState<Matter[]>([])
  const [selected, setSelected]   = useState<Template|null>(null)
  const [fields, setFields]       = useState<Record<string,string>>({})
  const [matterID, setMatterID]   = useState('')
  const [document, setDocument]   = useState('')
  const [loading, setLoading]     = useState(false)
  const [copied, setCopied]       = useState(false)

  useEffect(() => {
    Promise.all([api.get('/drafting/templates'), api.get('/matters')])
      .then(([t, m]) => {
        setTemplates(t.data.templates || [])
        setMatters(m.data.matters || [])
      })
  }, [])

  const selectTemplate = (t: Template) => {
    setSelected(t)
    setFields({})
    setDocument('')
  }

  const draft = async () => {
    if (!selected) return
    setLoading(true)
    setDocument('')
    try {
      const res = await api.post('/drafting/draft', {
        template_id: selected.id,
        matter_id:   matterID || undefined,
        fields,
      })
      setDocument(res.data.document || '')
    } catch {
      setDocument('Failed to generate document. Please try again.')
    } finally { setLoading(false) }
  }

  const copy = () => {
    navigator.clipboard.writeText(document)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const isTextarea = (field: string) =>
    ['facts', 'relief_sought', 'grounds', 'matter_description', 'dispute_description', 'payment_terms', 'release_scope'].includes(field)

  const inp = "w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="AI Drafting" />
      <main className="flex-1 flex overflow-hidden">

        {/* Template selector */}
        {!selected ? (
          <div className="flex-1 px-8 py-6 overflow-y-auto">
            <div className="mb-8">
              <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">AI Document Drafting</h1>
              <p className="text-white/25 text-sm mt-1">Generate Kenyan legal documents in seconds</p>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 max-w-4xl">
              {templates.map(t => (
                <button key={t.id} onClick={() => selectTemplate(t)}
                  className="bg-[#0f0f14] border border-white/5 rounded-2xl px-5 py-5 text-left hover:border-[#c9a84c]/30 hover:bg-[#c9a84c]/3 transition-all group">
                  <div className="text-2xl mb-3 opacity-60">{TEMPLATE_ICONS[t.id] || '📄'}</div>
                  <div className="text-sm text-white/65 font-medium group-hover:text-white/85">{t.name}</div>
                  <div className="text-[10px] text-white/25 mt-1">{t.fields.length} fields</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Form panel */}
            <div className="w-96 border-r border-white/5 flex flex-col flex-shrink-0 overflow-hidden">
              <div className="px-6 py-4 border-b border-white/5 flex items-center gap-3">
                <button onClick={() => setSelected(null)}
                  className="text-white/20 hover:text-white/55 transition-colors text-sm">←</button>
                <div>
                  <div className="text-sm font-medium text-[#e8e8ec]">{selected.name}</div>
                  <div className="text-[10px] text-white/25">Fill in the details below</div>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {/* Matter link */}
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Link to Matter (optional)</label>
                  <select value={matterID} onChange={e => setMatterID(e.target.value)}
                    className={inp}>
                    <option value="">No matter</option>
                    {matters.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
                  </select>
                </div>
                {/* Fields */}
                {selected.fields.map(field => (
                  <div key={field}>
                    <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">
                      {FIELD_LABELS[field] || field.replace(/_/g,' ')}
                    </label>
                    {isTextarea(field) ? (
                      <textarea
                        value={fields[field] || ''}
                        onChange={e => setFields(f => ({ ...f, [field]: e.target.value }))}
                        placeholder={`Enter ${FIELD_LABELS[field] || field}...`}
                        rows={3}
                        className={inp + ' resize-none'}
                      />
                    ) : (
                      <input
                        type="text"
                        value={fields[field] || ''}
                        onChange={e => setFields(f => ({ ...f, [field]: e.target.value }))}
                        placeholder={`Enter ${FIELD_LABELS[field] || field}...`}
                        className={inp}
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="px-6 py-4 border-t border-white/5">
                <button onClick={draft} disabled={loading}
                  className="w-full bg-[#c9a84c] text-[#08080a] font-semibold py-3 rounded-xl text-sm hover:opacity-85 disabled:opacity-40 transition-opacity">
                  {loading ? 'Generating...' : `Generate ${selected.name} →`}
                </button>
              </div>
            </div>

            {/* Document output */}
            <div className="flex-1 flex flex-col overflow-hidden">
              {!document && !loading ? (
                <div className="flex-1 flex items-center justify-center text-center">
                  <div>
                    <div className="text-4xl text-white/5 mb-4">{TEMPLATE_ICONS[selected.id] || '📄'}</div>
                    <p className="text-white/20 text-sm">Fill in the form and click Generate</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="px-6 py-4 border-b border-white/5 flex items-center justify-between flex-shrink-0">
                    <div className="text-sm text-white/40">Generated Document</div>
                    <div className="flex gap-2">
                      <button onClick={copy} disabled={!document}
                        className="text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/35 hover:text-white/60 transition-all">
                        {copied ? '✓ Copied' : 'Copy'}
                      </button>
                      <button onClick={draft} disabled={loading}
                        className="text-xs px-3 py-1.5 rounded-lg border border-[#c9a84c]/20 text-[#c9a84c] hover:bg-[#c9a84c]/8 transition-all">
                        Regenerate
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto px-8 py-6">
                    {loading ? (
                      <div className="space-y-3 animate-pulse">
                        {[1,2,3,4,5,6,7,8].map(i => (
                          <div key={i} className={`h-3.5 bg-white/5 rounded ${i%4===0?'w-1/2':i%3===0?'w-3/4':'w-full'}`} />
                        ))}
                      </div>
                    ) : (
                      <pre className="text-sm text-white/60 leading-relaxed whitespace-pre-wrap font-sans">
                        {document}
                      </pre>
                    )}
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
