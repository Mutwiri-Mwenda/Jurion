'use client'
import { useState, useEffect } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface IntakeField {
  id: string
  label: string
  field_type: string
  is_required: boolean
  position: number
  options: string
}

interface IntakeForm {
  id: string
  title: string
  description: string
  slug: string
  is_active: boolean
  created_at: string
  fields?: IntakeField[]
}

interface Submission {
  id: string
  form_id: string
  form_title: string
  submitter_name: string
  submitter_email: string
  submitter_phone: string
  status: string
  converted_client_id: string
  submitted_at: string
  values?: { field_id: string; field_label: string; value: string }[]
}

type View = 'forms' | 'submissions' | 'create' | 'submission-detail'

const FIELD_TYPES = ['text', 'textarea', 'email', 'phone', 'date', 'select']

const statusColor = (s: string) =>
  s === 'converted' ? 'text-emerald-400 bg-emerald-500/8 border-emerald-500/20'
  : s === 'new'     ? 'text-[#c9a84c] bg-[#c9a84c]/8 border-[#c9a84c]/20'
  : 'text-white/30 bg-white/3 border-white/8'

export default function IntakePage() {
  const [view, setView] = useState<View>('forms')
  const [forms, setForms] = useState<IntakeForm[]>([])
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [selectedSub, setSelectedSub] = useState<Submission | null>(null)
  const [loading, setLoading] = useState(true)
  const [converting, setConverting] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)

  // Create form state
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc]   = useState('')
  const [newFields, setNewFields] = useState<Omit<IntakeField, 'id' | 'form_id'>[]>([
    { label: 'Full Name',     field_type: 'text',     is_required: true,  position: 1, options: '' },
    { label: 'Email Address', field_type: 'email',    is_required: true,  position: 2, options: '' },
    { label: 'Phone Number',  field_type: 'phone',    is_required: false, position: 3, options: '' },
    { label: 'Matter Description', field_type: 'textarea', is_required: false, position: 4, options: '' },
  ])
  const [creating, setCreating] = useState(false)

  const loadForms = async () => {
    try {
      const res = await api.get('/intake/forms')
      setForms(res.data.forms || [])
    } catch {} finally { setLoading(false) }
  }

  const loadSubmissions = async () => {
    try {
      const res = await api.get('/intake/submissions')
      setSubmissions(res.data.submissions || [])
    } catch {}
  }

  useEffect(() => {
    loadForms()
    loadSubmissions()
  }, [])

  const createForm = async () => {
    if (!newTitle.trim()) return
    setCreating(true)
    try {
      await api.post('/intake/forms', {
        title: newTitle,
        description: newDesc,
        fields: newFields.filter(f => f.label.trim()),
      })
      await loadForms()
      setView('forms')
      setNewTitle('')
      setNewDesc('')
      setNewFields([
        { label: 'Full Name',     field_type: 'text',     is_required: true,  position: 1, options: '' },
        { label: 'Email Address', field_type: 'email',    is_required: true,  position: 2, options: '' },
        { label: 'Phone Number',  field_type: 'phone',    is_required: false, position: 3, options: '' },
        { label: 'Matter Description', field_type: 'textarea', is_required: false, position: 4, options: '' },
      ])
    } catch {} finally { setCreating(false) }
  }

  const deleteForm = async (id: string) => {
    if (!confirm('Delete this form? Existing submissions will be preserved.')) return
    await api.delete(`/intake/forms/${id}`)
    await loadForms()
  }

  const viewSubmission = async (sub: Submission) => {
    try {
      const res = await api.get(`/intake/submissions/${sub.id}`)
      setSelectedSub(res.data)
      setView('submission-detail')
    } catch {}
  }

  const convertToClient = async (subID: string) => {
    setConverting(true)
    try {
      await api.post(`/intake/submissions/${subID}/convert`)
      const res = await api.get(`/intake/submissions/${subID}`)
      setSelectedSub(res.data)
      await loadSubmissions()
    } catch {} finally { setConverting(false) }
  }

  const copyLink = (slug: string) => {
    const url = `${window.location.origin}/intake/${slug}`
    navigator.clipboard.writeText(url)
    setCopied(slug)
    setTimeout(() => setCopied(null), 2000)
  }

  const addField = () => setNewFields(f => [
    ...f,
    { label: '', field_type: 'text', is_required: false, position: f.length + 1, options: '' }
  ])

  const removeField = (i: number) =>
    setNewFields(f => f.filter((_, idx) => idx !== i))

  const updateField = (i: number, key: string, val: string | boolean) =>
    setNewFields(f => f.map((fld, idx) => idx === i ? { ...fld, [key]: val } : fld))

  const inp = "w-full bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Intake Forms" />
      <main className="flex-1 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="px-8 py-6 border-b border-white/5 flex-shrink-0 flex items-center justify-between">
          <div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Client Intake Forms</h1>
            <p className="text-white/25 text-sm mt-1">Create shareable forms to collect client information</p>
          </div>
          {view !== 'create' && (
            <button onClick={() => setView('create')}
              className="px-4 py-2 bg-[#c9a84c] text-[#08080a] text-sm font-semibold rounded-xl hover:opacity-85 transition-opacity">
              + New Form
            </button>
          )}
        </div>

        {/* Sub-tabs (forms / submissions) */}
        {view !== 'create' && view !== 'submission-detail' && (
          <div className="px-8 pt-5 flex gap-1 flex-shrink-0">
            {[
              { key: 'forms',       label: `Forms (${forms.length})` },
              { key: 'submissions', label: `Submissions (${submissions.length})` },
            ].map(t => (
              <button key={t.key} onClick={() => setView(t.key as View)}
                className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  view === t.key
                    ? 'bg-[#c9a84c]/15 text-[#c9a84c] border border-[#c9a84c]/20'
                    : 'text-white/30 hover:text-white/55 border border-transparent'
                }`}>
                {t.label}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-8 py-6">

          {/* ── FORMS LIST ── */}
          {view === 'forms' && (
            <div className="max-w-3xl space-y-4">
              {loading && <div className="text-white/20 text-sm animate-pulse">Loading…</div>}
              {!loading && forms.length === 0 && (
                <div className="text-center py-16">
                  <div className="text-white/8 text-5xl mb-4">◻</div>
                  <p className="text-white/20 text-sm">No intake forms yet.</p>
                  <p className="text-white/12 text-xs mt-1">Create a form and share the link with prospective clients.</p>
                </div>
              )}
              {forms.map(f => (
                <div key={f.id} className="bg-[#0f0f14] border border-white/5 rounded-xl p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-white/75">{f.title}</div>
                      {f.description && <div className="text-xs text-white/30 mt-0.5">{f.description}</div>}
                      <div className="text-[10px] text-white/20 mt-1">
                        {new Date(f.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button onClick={() => copyLink(f.slug)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/35 hover:text-white/60 transition-all">
                        {copied === f.slug ? '✓ Copied' : 'Copy Link'}
                      </button>
                      <a href={`/intake/${f.slug}`} target="_blank" rel="noopener noreferrer"
                        className="text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/35 hover:text-white/60 transition-all">
                        Preview
                      </a>
                      <button onClick={() => deleteForm(f.id)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-red-500/15 text-red-400/50 hover:text-red-400 transition-all">
                        Delete
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 text-[10px] text-white/20">
                    Share: <span className="text-white/35">{typeof window !== 'undefined' ? window.location.origin : ''}/intake/{f.slug}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── SUBMISSIONS LIST ── */}
          {view === 'submissions' && (
            <div className="max-w-3xl space-y-3">
              {submissions.length === 0 && (
                <div className="text-center py-16">
                  <p className="text-white/20 text-sm">No submissions yet.</p>
                  <p className="text-white/12 text-xs mt-1">Clients will appear here after they submit your intake form.</p>
                </div>
              )}
              {submissions.map(s => (
                <div key={s.id} onClick={() => viewSubmission(s)}
                  className="bg-[#0f0f14] border border-white/5 rounded-xl px-5 py-4 cursor-pointer hover:border-white/10 transition-all">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-white/70 font-medium">{s.submitter_name || '(Unnamed)'}</div>
                      <div className="text-xs text-white/30 mt-0.5">{s.submitter_email}</div>
                      <div className="text-[10px] text-white/20 mt-1">
                        {s.form_title} · {new Date(s.submitted_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </div>
                    </div>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border capitalize flex-shrink-0 ${statusColor(s.status)}`}>
                      {s.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── CREATE FORM ── */}
          {view === 'create' && (
            <div className="max-w-2xl space-y-6">
              <button onClick={() => setView('forms')}
                className="text-white/20 hover:text-white/55 transition-colors text-sm">← Back</button>
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Form Title</label>
                  <input value={newTitle} onChange={e => setNewTitle(e.target.value)}
                    placeholder="e.g. New Client Intake Form" className={inp} />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">Description (optional)</label>
                  <input value={newDesc} onChange={e => setNewDesc(e.target.value)}
                    placeholder="Brief description shown to the client" className={inp} />
                </div>
              </div>

              <div>
                <div className="text-[10px] uppercase tracking-widest text-white/30 mb-3">Form Fields</div>
                <div className="space-y-3">
                  {newFields.map((f, i) => (
                    <div key={i} className="bg-[#0f0f14] border border-white/5 rounded-xl p-4 flex gap-3 items-start">
                      <div className="flex-1 grid grid-cols-2 gap-3">
                        <input value={f.label} onChange={e => updateField(i, 'label', e.target.value)}
                          placeholder="Field label" className={inp + ' text-xs'} />
                        <select value={f.field_type} onChange={e => updateField(i, 'field_type', e.target.value)}
                          className={inp + ' text-xs'}>
                          {FIELD_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                      <label className="flex items-center gap-1.5 text-xs text-white/35 flex-shrink-0 pt-2.5 cursor-pointer">
                        <input type="checkbox" checked={f.is_required}
                          onChange={e => updateField(i, 'is_required', e.target.checked)}
                          className="accent-[#c9a84c]" />
                        Required
                      </label>
                      <button onClick={() => removeField(i)}
                        className="text-white/15 hover:text-red-400 transition-colors text-lg flex-shrink-0 pt-1.5">×</button>
                    </div>
                  ))}
                  <button onClick={addField}
                    className="w-full py-2.5 border border-dashed border-white/10 rounded-xl text-xs text-white/25 hover:text-white/45 hover:border-white/20 transition-all">
                    + Add Field
                  </button>
                </div>
              </div>

              <button onClick={createForm} disabled={creating || !newTitle.trim()}
                className="px-6 py-2.5 bg-[#c9a84c] text-[#08080a] text-sm font-semibold rounded-xl hover:opacity-85 disabled:opacity-40 transition-opacity">
                {creating ? 'Creating…' : 'Create Form →'}
              </button>
            </div>
          )}

          {/* ── SUBMISSION DETAIL ── */}
          {view === 'submission-detail' && selectedSub && (
            <div className="max-w-2xl space-y-5">
              <button onClick={() => setView('submissions')}
                className="text-white/20 hover:text-white/55 transition-colors text-sm">← Back to Submissions</button>

              <div className="bg-[#0f0f14] border border-white/5 rounded-xl p-6 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-base font-medium text-white/75">{selectedSub.submitter_name || '(Unnamed)'}</div>
                    <div className="text-xs text-white/30 mt-0.5">{selectedSub.submitter_email}</div>
                    {selectedSub.submitter_phone && (
                      <div className="text-xs text-white/25">{selectedSub.submitter_phone}</div>
                    )}
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border capitalize ${statusColor(selectedSub.status)}`}>
                    {selectedSub.status}
                  </span>
                </div>

                <div className="text-[10px] text-white/20">
                  Submitted via <span className="text-white/35">{selectedSub.form_title}</span> on{' '}
                  {new Date(selectedSub.submitted_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}
                </div>

                {selectedSub.values && selectedSub.values.length > 0 && (
                  <div className="space-y-3 border-t border-white/5 pt-4">
                    {selectedSub.values.map((v, i) => (
                      <div key={i}>
                        <div className="text-[10px] uppercase tracking-widest text-white/25 mb-1">{v.field_label}</div>
                        <div className="text-sm text-white/60">{v.value || '—'}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {selectedSub.status !== 'converted' ? (
                <button onClick={() => convertToClient(selectedSub.id)} disabled={converting}
                  className="px-6 py-2.5 bg-[#c9a84c] text-[#08080a] text-sm font-semibold rounded-xl hover:opacity-85 disabled:opacity-40 transition-opacity">
                  {converting ? 'Converting…' : 'Convert to Client →'}
                </button>
              ) : (
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  <span>Converted to client</span>
                  {selectedSub.converted_client_id && (
                    <a href={`/clients`} className="underline underline-offset-2 hover:text-emerald-300 transition-colors">
                      View in Clients →
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

        </div>
      </main>
    </div>
  )
}
