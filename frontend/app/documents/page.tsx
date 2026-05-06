'use client'
import { useState, useEffect, useRef } from 'react'
import Sidebar from '@/components/Sidebar'
import api from '@/lib/api'

interface Document {
  id: string; matter_id: string|null; original_name: string
  file_size: number; mime_type: string; created_at: string
}
interface Matter { id: string; title: string }

const fileIcon = (mime: string) => {
  if (mime.includes('pdf')) return '📄'
  if (mime.includes('word') || mime.includes('document')) return '📝'
  if (mime.includes('sheet') || mime.includes('excel')) return '📊'
  if (mime.includes('image')) return '🖼'
  return '📎'
}
const fileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024*1024) return `${(bytes/1024).toFixed(1)} KB`
  return `${(bytes/1024/1024).toFixed(1)} MB`
}

export default function DocumentsPage() {
  const [docs, setDocs]           = useState<Document[]>([])
  const [matters, setMatters]     = useState<Matter[]>([])
  const [matterFilter, setMatterFilter] = useState('')
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading]     = useState(true)
  const [dragOver, setDragOver]   = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = async (mID = matterFilter) => {
    const res = await api.get(`/documents${mID ? `?matter_id=${mID}` : ''}`)
    setDocs(res.data.documents || [])
  }

  useEffect(() => {
    Promise.all([api.get('/documents'), api.get('/matters')])
      .then(([d, m]) => {
        setDocs(d.data.documents || [])
        setMatters(m.data.matters || [])
      }).finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [matterFilter])

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(true)
    try {
      for (const file of Array.from(files)) {
        const form = new FormData()
        form.append('file', file)
        if (matterFilter) form.append('matter_id', matterFilter)
        await api.post('/documents/upload', form, {
          headers: { 'Content-Type': 'multipart/form-data' }
        })
      }
      await load()
    } catch { alert('Upload failed') }
    finally { setUploading(false) }
  }

  const download = async (doc: Document) => {
    const res = await api.get(`/documents/${doc.id}/download`, { responseType: 'blob' })
    const url = URL.createObjectURL(res.data)
    const a   = document.createElement('a')
    a.href = url; a.download = doc.original_name; a.click()
    URL.revokeObjectURL(url)
  }

  const del = async (id: string) => {
    await api.delete(`/documents/${id}`)
    setDocs(p => p.filter(d => d.id !== id))
  }

  const filtered = docs

  return (
    <div className="flex h-screen overflow-hidden bg-[#08080a]">
      <Sidebar active="Documents" />
      <main className="flex-1 flex flex-col overflow-hidden">

        {/* Header */}
        <div className="px-8 py-5 border-b border-white/5 flex items-center justify-between flex-shrink-0">
          <div>
            <h1 className="font-serif font-light text-2xl text-[#e8e8ec]">Documents</h1>
            <p className="text-white/25 text-sm mt-0.5">{docs.length} files stored</p>
          </div>
          <div className="flex items-center gap-3">
            <select value={matterFilter} onChange={e => setMatterFilter(e.target.value)}
              className="bg-[#14141a] border border-white/8 rounded-lg px-3 py-2 text-xs text-white/35 outline-none focus:border-[#c9a84c]/40">
              <option value="">All matters</option>
              {matters.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
            <button onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="bg-[#c9a84c] text-[#08080a] px-4 py-2 rounded-xl text-sm font-semibold hover:opacity-85 disabled:opacity-40 transition-opacity">
              {uploading ? 'Uploading...' : '+ Upload'}
            </button>
            <input ref={fileRef} type="file" multiple className="hidden"
              onChange={e => upload(e.target.files)} />
          </div>
        </div>

        {/* Drop zone + content */}
        <div className="flex-1 overflow-y-auto px-8 py-6"
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); upload(e.dataTransfer.files) }}>

          {/* Drag overlay */}
          {dragOver && (
            <div className="fixed inset-0 z-50 bg-[#c9a84c]/5 border-2 border-dashed border-[#c9a84c]/40 flex items-center justify-center">
              <div className="text-[#c9a84c] text-lg font-serif">Drop files to upload</div>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 gap-3">
              {[1,2,3].map(i => <div key={i} className="h-16 bg-[#0f0f14] rounded-2xl animate-pulse" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center pb-20">
              <div className="text-5xl text-white/5 mb-4">📎</div>
              <p className="text-white/20 text-sm mb-2">No documents yet</p>
              <p className="text-white/15 text-xs mb-6">Upload pleadings, contracts, correspondence and more</p>
              <button onClick={() => fileRef.current?.click()}
                className="text-sm text-[#c9a84c] hover:text-[#e8c878] transition-colors border border-[#c9a84c]/20 px-4 py-2 rounded-xl">
                + Upload first document
              </button>
              <p className="text-white/10 text-xs mt-4">or drag and drop files here</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map(doc => (
                <div key={doc.id}
                  className="bg-[#0f0f14] border border-white/5 rounded-2xl px-5 py-4 flex items-center gap-4 hover:border-white/10 transition-colors group">
                  <div className="text-2xl flex-shrink-0">{fileIcon(doc.mime_type)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-white/65 truncate">{doc.original_name}</div>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="text-[10px] text-white/25">{fileSize(doc.file_size)}</span>
                      {doc.matter_id && (
                        <span className="text-[10px] text-[#c9a84c]/60">
                          {matters.find(m => m.id === doc.matter_id)?.title || 'Matter'}
                        </span>
                      )}
                      <span className="text-[10px] text-white/20">
                        {new Date(doc.created_at).toLocaleDateString('en-KE', { day:'numeric', month:'short', year:'numeric' })}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => download(doc)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/35 hover:text-white/60 hover:border-white/20 transition-all">
                      Download
                    </button>
                    <button onClick={() => del(doc.id)}
                      className="text-xs px-3 py-1.5 rounded-lg border border-red-500/20 text-red-400/50 hover:text-red-400 hover:border-red-500/40 transition-all">
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
