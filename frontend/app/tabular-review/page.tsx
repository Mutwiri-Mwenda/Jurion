'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface TabularReview {
  id: string
  title: string
  status: string
  created_at: string
}

const statusColor: Record<string, string> = {
  draft:      'text-white/30 bg-white/5',
  processing: 'text-yellow-400 bg-yellow-400/10',
  complete:   'text-emerald-400 bg-emerald-400/10',
  failed:     'text-red-400 bg-red-400/10',
}

export default function TabularReviewPage() {
  const router = useRouter()
  const [reviews, setReviews]   = useState<TabularReview[]>([])
  const [loading, setLoading]   = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle]       = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => { fetchReviews() }, [])

  async function fetchReviews() {
    try {
      const res = await api.get('/tabular-reviews')
      setReviews(res.data.reviews || [])
    } catch {} finally { setLoading(false) }
  }

  async function createReview() {
    if (!title.trim()) return
    setCreating(true)
    try {
      const res = await api.post('/tabular-reviews', { title })
      router.push(`/tabular-review/${res.data.id}`)
    } catch { setCreating(false) }
  }

  async function deleteReview(id: string, e: React.MouseEvent) {
    e.stopPropagation()
    if (!confirm('Delete this review?')) return
    await api.delete(`/tabular-reviews/${id}`)
    setReviews(p => p.filter(r => r.id !== id))
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Tabular Review" />

      <main className="flex-1 overflow-y-auto px-8 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-[#c9a84c] mb-2">AI Tools</div>
            <h1 className="font-serif font-light text-3xl text-[#e8e8ec]">Tabular Review</h1>
            <p className="text-white/25 text-sm mt-1">
              Upload documents and extract key clauses into a structured grid
            </p>
          </div>
          <button
            onClick={() => setShowForm(true)}
            className="bg-[#c9a84c] text-[#08080a] px-5 py-2.5 rounded-xl text-sm font-bold hover:opacity-85 transition-opacity"
          >
            + New Review
          </button>
        </div>

        {/* Create form */}
        {showForm && (
          <div className="bg-[#0f0f14] border border-white/8 rounded-2xl p-5 mb-6">
            <p className="text-xs text-white/40 mb-3">Review title</p>
            <div className="flex gap-3">
              <input
                autoFocus
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && createReview()}
                placeholder="e.g. Lease Agreements Q1 2025"
                className="flex-1 bg-[#14141a] border border-white/8 rounded-xl px-4 py-2.5 text-sm text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"
              />
              <button
                onClick={createReview}
                disabled={creating || !title.trim()}
                className="bg-[#c9a84c] text-[#08080a] px-5 py-2.5 rounded-xl text-sm font-bold hover:opacity-85 disabled:opacity-40 transition-opacity"
              >
                {creating ? '...' : 'Create'}
              </button>
              <button
                onClick={() => setShowForm(false)}
                className="px-4 py-2.5 rounded-xl text-sm text-white/25 hover:text-white/50 hover:bg-white/5 transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <div className="flex gap-1.5">
              {[0,1,2].map(i => (
                <div key={i} className="w-1.5 h-1.5 bg-white/20 rounded-full animate-bounce"
                  style={{animationDelay:`${i*0.15}s`}} />
              ))}
            </div>
          </div>
        ) : reviews.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="text-4xl mb-4 opacity-20">⊞</div>
            <p className="text-white/20 text-sm">No reviews yet</p>
            <p className="text-white/15 text-xs mt-1">Create one to extract insights from your documents</p>
          </div>
        ) : (
          <div className="space-y-2">
            {reviews.map(r => (
              <div
                key={r.id}
                onClick={() => router.push(`/tabular-review/${r.id}`)}
                className="group bg-[#0f0f14] border border-white/5 hover:border-white/10 rounded-2xl px-5 py-4 flex items-center justify-between cursor-pointer transition-all"
              >
                <div className="flex items-center gap-4">
                  <span className="text-white/20 text-lg">⊞</span>
                  <div>
                    <p className="text-sm text-white/65 group-hover:text-white/80 transition-colors">{r.title}</p>
                    <p className="text-[10px] text-white/20 mt-0.5">
                      {new Date(r.created_at).toLocaleDateString('en-KE', {
                        day: 'numeric', month: 'short', year: 'numeric'
                      })}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`text-[10px] px-2.5 py-1 rounded-full font-medium ${statusColor[r.status] || statusColor.draft}`}>
                    {r.status}
                  </span>
                  <button
                    onClick={e => deleteReview(r.id, e)}
                    className="opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 transition-all text-base"
                  >
                    ×
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}