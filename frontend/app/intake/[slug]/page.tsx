'use client'
import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'

interface IntakeField {
  id: string
  label: string
  field_type: string
  is_required: boolean
  options: string
}

interface IntakeForm {
  id: string
  title: string
  description: string
  fields: IntakeField[]
}

export default function PublicIntakeFormPage() {
  const params = useParams()
  const slug = params.slug as string

  const [form, setForm]       = useState<IntakeForm | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [values, setValues]   = useState<Record<string, string>>({})
  const [meta, setMeta]       = useState({ name: '', email: '', phone: '' })
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted]   = useState(false)
  const [error, setError]           = useState('')

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'}/intake/public/${slug}`)
      .then(r => {
        if (!r.ok) throw new Error()
        return r.json()
      })
      .then(setForm)
      .catch(() => setNotFound(true))
  }, [slug])

  const submit = async () => {
    if (!meta.name.trim() || !meta.email.trim()) {
      setError('Name and email are required.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080'}/intake/public/${slug}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            submitter_name:  meta.name,
            submitter_email: meta.email,
            submitter_phone: meta.phone,
            values,
          }),
        }
      )
      if (!res.ok) throw new Error()
      setSubmitted(true)
    } catch {
      setError('Submission failed. Please try again.')
    } finally { setSubmitting(false) }
  }

  if (notFound) {
    return (
      <div className="min-h-screen bg-[#08080a] flex items-center justify-center">
        <div className="text-center">
          <div className="font-serif text-2xl text-white/20 mb-2">Form not found</div>
          <p className="text-white/15 text-sm">This form may no longer be active.</p>
        </div>
      </div>
    )
  }

  if (!form) {
    return (
      <div className="min-h-screen bg-[#08080a] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#c9a84c]/30 border-t-[#c9a84c] rounded-full animate-spin" />
      </div>
    )
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#08080a] flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="text-4xl text-[#c9a84c] mb-4">✓</div>
          <div className="font-serif text-xl text-white/70 mb-2">Thank you</div>
          <p className="text-white/35 text-sm">
            Your information has been submitted. We will be in touch shortly.
          </p>
        </div>
      </div>
    )
  }

  const inp = "w-full bg-[#0f0f14] border border-white/10 rounded-xl px-4 py-3 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"

  return (
    <div className="min-h-screen bg-[#08080a] flex items-start justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        {/* Branding */}
        <div className="text-center mb-8">
          <div className="font-serif text-2xl font-light tracking-tight mb-1">
            <span className="text-[#c9a84c]">J</span>
            <span className="text-white/50">urion</span>
          </div>
        </div>

        <div className="bg-[#0c0c10] border border-white/5 rounded-2xl p-8 space-y-6">
          <div>
            <h1 className="font-serif font-light text-xl text-[#e8e8ec]">{form.title}</h1>
            {form.description && (
              <p className="text-sm text-white/35 mt-1">{form.description}</p>
            )}
          </div>

          {/* Built-in contact fields */}
          <div className="space-y-4">
            <div>
              <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">
                Full Name <span className="text-red-400">*</span>
              </label>
              <input value={meta.name} onChange={e => setMeta(m => ({ ...m, name: e.target.value }))}
                placeholder="Your full name" className={inp} />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">
                Email Address <span className="text-red-400">*</span>
              </label>
              <input type="email" value={meta.email} onChange={e => setMeta(m => ({ ...m, email: e.target.value }))}
                placeholder="your@email.com" className={inp} />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">
                Phone Number
              </label>
              <input value={meta.phone} onChange={e => setMeta(m => ({ ...m, phone: e.target.value }))}
                placeholder="+254 7XX XXX XXX" className={inp} />
            </div>
          </div>

          {/* Custom fields */}
          {form.fields.length > 0 && (
            <div className="space-y-4 border-t border-white/5 pt-4">
              {form.fields.map(field => (
                <div key={field.id}>
                  <label className="text-[10px] uppercase tracking-widest text-white/30 mb-1.5 block">
                    {field.label}
                    {field.is_required && <span className="text-red-400 ml-1">*</span>}
                  </label>
                  {field.field_type === 'textarea' ? (
                    <textarea
                      value={values[field.id] || ''}
                      onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
                      rows={4}
                      placeholder={`Enter ${field.label.toLowerCase()}...`}
                      className={inp + ' resize-none'}
                    />
                  ) : field.field_type === 'select' && field.options ? (
                    <select
                      value={values[field.id] || ''}
                      onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
                      className={inp}>
                      <option value="">Select an option</option>
                      {field.options.split(',').map(o => (
                        <option key={o.trim()} value={o.trim()}>{o.trim()}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.field_type === 'email' ? 'email' : field.field_type === 'date' ? 'date' : 'text'}
                      value={values[field.id] || ''}
                      onChange={e => setValues(v => ({ ...v, [field.id]: e.target.value }))}
                      placeholder={`Enter ${field.label.toLowerCase()}...`}
                      className={inp}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="text-xs text-red-400 bg-red-500/8 border border-red-500/15 rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          <button onClick={submit} disabled={submitting}
            className="w-full py-3 bg-[#c9a84c] text-[#08080a] font-semibold rounded-xl text-sm hover:opacity-85 disabled:opacity-40 transition-opacity">
            {submitting ? 'Submitting…' : 'Submit →'}
          </button>
        </div>

        <p className="text-center text-[10px] text-white/15 mt-6">
          Powered by Jurion — Legal Practice Management
        </p>
      </div>
    </div>
  )
}
