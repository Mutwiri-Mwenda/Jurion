'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface TRDocument {
  id: string; name: string; file_type: string; status: string
}
interface TRColumn {
  id: string; name: string; prompt: string; position: number
}
interface TRCell {
  id: string; document_id: string; column_id: string
  value: string; citation: string; status: string
}
interface Review {
  id: string; title: string; status: string
  documents: TRDocument[]; columns: TRColumn[]; cells: TRCell[]
}

const docStatusColor: Record<string, string> = {
  ready:      'text-emerald-400',
  pending:    'text-yellow-400',
  processing: 'text-blue-400',
  failed:     'text-red-400',
}

export default function TabularReviewDetailPage() {
  const { id } = useParams<{ id: string }>()
  const router  = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)

  const [review,    setReview]    = useState<Review | null>(null)
  const [loading,   setLoading]   = useState(true)
  const [uploading, setUploading] = useState(false)
  const [extracting,setExtracting]= useState(false)
  const [expandedCell, setExpandedCell] = useState<string | null>(null)

  // Column form
  const [showColForm, setShowColForm] = useState(false)
  const [colName,   setColName]   = useState('')
  const [colPrompt, setColPrompt] = useState('')
  const [addingCol, setAddingCol] = useState(false)

  const fetchReview = useCallback(async () => {
    try {
      const res = await api.get(`/tabular-reviews/${id}`)
      setReview(res.data)
      return res.data as Review
    } catch {} finally { setLoading(false) }
  }, [id])

  useEffect(() => { fetchReview() }, [fetchReview])

  // Poll while processing
  useEffect(() => {
    if (!review || review.status !== 'processing') return
    const interval = setInterval(async () => {
      const res = await api.get(`/tabular-reviews/${id}/status`)
      if (res.data.status === 'complete' || res.data.status === 'failed') {
        clearInterval(interval)
        setExtracting(false)
        fetchReview()
      }
    }, 2500)
    return () => clearInterval(interval)
  }, [review?.status, id, fetchReview])

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files
    if (!files || files.length === 0) return
    setUploading(true)
    const form = new FormData()
    Array.from(files).forEach(f => form.append('documents', f))
    try {
      await api.post(`/tabular-reviews/${id}/documents`, form, {
        headers: { 'Content-Type': 'multipart/form-data' }
      })
      await fetchReview()
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function addColumn() {
    if (!colName.trim() || !colPrompt.trim()) return
    setAddingCol(true)
    try {
      await api.post(`/tabular-reviews/${id}/columns`, {
        name: colName, prompt: colPrompt,
        position: review?.columns.length || 0,
      })
      setColName(''); setColPrompt(''); setShowColForm(false)
      await fetchReview()
    } finally { setAddingCol(false) }
  }

  async function deleteColumn(colId: string) {
    await api.delete(`/tabular-reviews/${id}/columns/${colId}`)
    await fetchReview()
  }

  async function runExtraction() {
    if (!review) return
    if (review.documents.length === 0) return alert('Upload at least one document first.')
    if (review.columns.length === 0)   return alert('Add at least one column first.')
    setExtracting(true)
    await api.post(`/tabular-reviews/${id}/extract`)
    await fetchReview()
  }

  function getCell(docId: string, colId: string) {
    return review?.cells.find(c => c.document_id === docId && c.column_id === colId)
  }

  function cellStatusIcon(status?: string) {
    if (status === 'done')       return <span className="text-emerald-400 text-xs">✓</span>
    if (status === 'failed')     return <span className="text-red-400 text-xs">✗</span>
    if (status === 'processing') return (
      <div className="flex gap-0.5">
        {[0,1,2].map(i => (
          <div key={i} className="w-1 h-1 bg-[#c9a84c]/40 rounded-full animate-bounce"
            style={{animationDelay:`${i*0.15}s`}} />
        ))}
      </div>
    )
    return <span className="text-white/15 text-xs">—</span>
  }

  const isProcessing = review?.status === 'processing' || extracting

  if (loading) return (
    <div className="flex h-screen bg-[#08080a]">
      <Sidebar active="Tabular Review" />
      <div className="flex-1 flex items-center justify-center">
        <div className="flex gap-1.5">
          {[0,1,2].map(i => (
            <div key={i} className="w-1.5 h-1.5 bg-white/20 rounded-full animate-bounce"
              style={{animationDelay:`${i*0.15}s`}} />
          ))}
        </div>
      </div>
    </div>
  )

  if (!review) return (
    <div className="flex h-screen bg-[#08080a]">
      <Sidebar active="Tabular Review" />
      <div className="flex-1 flex items-center justify-center text-white/25 text-sm">Review not found.</div>
    </div>
  )

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Tabular Review" />

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 flex-shrink-0">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push('/tabular-review')}
              className="text-white/20 hover:text-white/55 transition-colors text-lg"
            >
              ←
            </button>
            <div>
              <h1 className="text-sm font-medium text-white/65">{review.title}</h1>
              <p className="text-[10px] text-white/20 capitalize mt-0.5">{review.status}</p>
            </div>
          </div>
          <button
            onClick={runExtraction}
            disabled={isProcessing}
            className="bg-[#c9a84c] text-[#08080a] px-5 py-2 rounded-xl text-sm font-bold hover:opacity-85 disabled:opacity-40 transition-opacity flex items-center gap-2"
          >
            {isProcessing ? (
              <>
                <div className="flex gap-0.5">
                  {[0,1,2].map(i => (
                    <div key={i} className="w-1 h-1 bg-[#08080a]/50 rounded-full animate-bounce"
                      style={{animationDelay:`${i*0.15}s`}} />
                  ))}
                </div>
                Extracting...
              </>
            ) : '▶ Run Extraction'}
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          {/* Left panel */}
          <div className="w-64 border-r border-white/5 flex flex-col flex-shrink-0 overflow-y-auto py-4 px-3 gap-5">

            {/* Documents */}
            <div>
              <div className="flex items-center justify-between px-2 mb-3">
                <span className="text-[9px] uppercase tracking-widest text-white/20">Documents</span>
                <button
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="text-[10px] text-[#c9a84c] hover:text-[#e8c878] transition-colors"
                >
                  {uploading ? '...' : '+ Upload'}
                </button>
              </div>
              <input
                ref={fileRef} type="file" multiple
                accept=".pdf,.docx,.doc,.png,.jpg,.jpeg,.tiff"
                onChange={handleUpload} className="hidden"
              />
              {review.documents.length === 0 ? (
                <div
                  onClick={() => fileRef.current?.click()}
                  className="border border-dashed border-white/8 rounded-xl px-3 py-5 text-center cursor-pointer hover:border-white/15 transition-colors"
                >
                  <p className="text-xs text-white/20">Drop documents here</p>
                  <p className="text-[10px] text-white/12 mt-1">PDF, DOCX, images</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {review.documents.map(doc => (
                    <div key={doc.id} className="flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-white/3">
                      <span className="text-white/20 text-xs flex-shrink-0">📄</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-white/45 truncate">{doc.name}</p>
                        <span className={`text-[9px] ${docStatusColor[doc.status] || 'text-white/20'}`}>
                          {doc.status}
                        </span>
                      </div>
                    </div>
                  ))}
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="w-full text-[10px] text-white/20 hover:text-white/40 py-1.5 transition-colors"
                  >
                    + Add more
                  </button>
                </div>
              )}
            </div>

            {/* Divider */}
            <div className="border-t border-white/5" />

            {/* Columns */}
            <div>
              <div className="flex items-center justify-between px-2 mb-3">
                <span className="text-[9px] uppercase tracking-widest text-white/20">Columns</span>
                <button
                  onClick={() => setShowColForm(s => !s)}
                  className="text-[10px] text-[#c9a84c] hover:text-[#e8c878] transition-colors"
                >
                  + Add
                </button>
              </div>

              {showColForm && (
                <div className="bg-[#14141a] border border-white/8 rounded-xl p-3 mb-3 space-y-2">
                  <input
                    autoFocus
                    type="text"
                    value={colName}
                    onChange={e => setColName(e.target.value)}
                    placeholder="Column name"
                    className="w-full bg-[#0f0f14] border border-white/8 rounded-lg px-3 py-2 text-xs text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 transition-colors"
                  />
                  <textarea
                    value={colPrompt}
                    onChange={e => setColPrompt(e.target.value)}
                    placeholder="What to extract (e.g. Extract all party names)"
                    rows={3}
                    className="w-full bg-[#0f0f14] border border-white/8 rounded-lg px-3 py-2 text-xs text-[#e8e8ec] placeholder-white/20 outline-none focus:border-[#c9a84c]/40 resize-none transition-colors"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={addColumn}
                      disabled={addingCol || !colName.trim() || !colPrompt.trim()}
                      className="flex-1 bg-[#c9a84c] text-[#08080a] rounded-lg py-1.5 text-xs font-bold hover:opacity-85 disabled:opacity-40 transition-opacity"
                    >
                      {addingCol ? '...' : 'Add'}
                    </button>
                    <button
                      onClick={() => setShowColForm(false)}
                      className="flex-1 bg-white/5 text-white/35 rounded-lg py-1.5 text-xs hover:bg-white/8 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {review.columns.length === 0 ? (
                <p className="text-xs text-white/15 text-center py-4">No columns yet</p>
              ) : (
                <div className="space-y-1">
                  {review.columns.map(col => (
                    <div key={col.id} className="group flex items-start gap-2 px-2 py-2 rounded-lg hover:bg-white/3">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-white/55 font-medium">{col.name}</p>
                        <p className="text-[10px] text-white/20 truncate mt-0.5">{col.prompt}</p>
                      </div>
                      <button
                        onClick={() => deleteColumn(col.id)}
                        className="opacity-0 group-hover:opacity-100 text-white/20 hover:text-red-400 transition-all text-sm mt-0.5"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Grid */}
          <div className="flex-1 overflow-auto">
            {review.documents.length === 0 || review.columns.length === 0 ? (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <div className="text-5xl mb-4 opacity-10">⊞</div>
                  <p className="text-white/20 text-sm">Upload documents and add columns</p>
                  <p className="text-white/12 text-xs mt-1">Then run extraction to populate the grid</p>
                </div>
              </div>
            ) : (
              <table className="w-full text-sm border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#0a0a0f] border-b border-white/5">
                    <th className="text-left px-5 py-3.5 text-[10px] uppercase tracking-widest text-white/20 font-medium w-52 border-r border-white/5">
                      Document
                    </th>
                    {review.columns.map(col => (
                      <th key={col.id}
                        className="text-left px-5 py-3.5 text-[10px] uppercase tracking-widest text-white/20 font-medium border-r border-white/5 min-w-[200px]">
                        {col.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {review.documents.map((doc, i) => (
                    <tr key={doc.id}
                      className={`border-b border-white/4 ${i % 2 === 0 ? 'bg-[#08080a]' : 'bg-[#0a0a0f]'}`}>
                      <td className="px-5 py-4 border-r border-white/5 align-top">
                        <div className="flex items-center gap-2">
                          <span className="text-white/20 text-xs flex-shrink-0">📄</span>
                          <span className="text-xs text-white/45 truncate max-w-[140px]">{doc.name}</span>
                        </div>
                      </td>
                      {review.columns.map(col => {
                        const cell    = getCell(doc.id, col.id)
                        const cellKey = `${doc.id}-${col.id}`
                        const isExpanded = expandedCell === cellKey

                        return (
                          <td key={col.id} className="px-5 py-4 border-r border-white/4 align-top">
                            {!cell ? (
                              <span className="text-white/15 text-xs">—</span>
                            ) : (
                              <div>
                                <div className="flex items-start gap-2">
                                  <div className="mt-0.5 flex-shrink-0">{cellStatusIcon(cell.status)}</div>
                                  <span className={`text-xs leading-relaxed ${
                                    cell.status === 'failed'     ? 'text-red-400/60' :
                                    cell.status === 'processing' ? 'text-white/20' :
                                    'text-white/55'
                                  }`}>
                                    {cell.status === 'processing' ? '' :
                                     cell.status === 'failed'     ? 'Failed' :
                                     cell.value || 'Not found'}
                                  </span>
                                </div>
                                {cell.citation && (
                                  <button
                                    onClick={() => setExpandedCell(isExpanded ? null : cellKey)}
                                    className="mt-2 text-[9px] text-[#c9a84c]/60 hover:text-[#c9a84c] transition-colors"
                                  >
                                    {isExpanded ? '▲ Hide source' : '▼ View source'}
                                  </button>
                                )}
                                {isExpanded && cell.citation && (
                                  <div className="mt-2 px-3 py-2 bg-[#c9a84c]/5 border border-[#c9a84c]/15 rounded-lg text-[10px] text-[#c9a84c]/60 leading-relaxed italic">
                                    "{cell.citation}"
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}