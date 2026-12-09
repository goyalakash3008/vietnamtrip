import { useEffect, useRef, useState } from 'react'
import { Eye, Trash2, FileText, Paperclip, Loader2, User, Download } from 'lucide-react'
import Modal from './Modal'
import { api } from '../api'
import { docType } from '../docTypes'

const isImg = (f) => (f.mime || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.filename || '')

export default function DocumentDetailModal({ trip, doc, onClose, onChanged }) {
  const t = docType(doc.doc_type)
  const [files, setFiles] = useState(doc.files || [])
  const [thumbs, setThumbs] = useState({})
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  const urls = useRef([])

  const refetch = () => api.documents(trip.id).then(ds => {
    const d = ds.find(x => x.id === doc.id)
    if (d) setFiles(d.files)
    onChanged?.()
  }).catch(() => {})

  useEffect(() => {
    let alive = true
    files.forEach(f => {
      if (isImg(f) && !thumbs[f.id]) {
        api.docFileBlob(f.id).then(b => {
          if (!alive) return
          const u = URL.createObjectURL(b); urls.current.push(u)
          setThumbs(s => ({ ...s, [f.id]: u }))
        }).catch(() => {})
      }
    })
    return () => { alive = false }
  }, [files])
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), [])

  const view = async (f) => { try { const b = await api.docFileBlob(f.id); window.open(URL.createObjectURL(b), '_blank') } catch {} }
  const download = async (f) => {
    try {
      const b = await api.docFileBlob(f.id)
      const u = URL.createObjectURL(b); const a = document.createElement('a')
      a.href = u; a.download = f.filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000)
    } catch {}
  }
  const delFile = async (f) => { if (!confirm('Delete this file?')) return; await api.deleteDocFile(f.id); setFiles(files.filter(x => x.id !== f.id)); onChanged?.() }
  const pick = async (e) => {
    const picked = Array.from(e.target.files || [])
    if (inputRef.current) inputRef.current.value = ''
    if (!picked.length) return
    setBusy(true)
    try { const fd = new FormData(); picked.forEach(f => fd.append('files', f)); await api.addDocFiles(trip.id, doc.id, fd); await refetch() }
    finally { setBusy(false) }
  }

  return (
    <Modal title={doc.title} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-1.5 mb-4">
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md inline-flex items-center gap-1" style={{ background: `${t.color}1f`, color: t.color }}>
          <t.icon size={12} /> {doc.doc_type}
        </span>
        {doc.member_name && (
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 inline-flex items-center gap-1"><User size={11} /> {doc.member_name}</span>
        )}
        {doc.note && <span className="text-[12px] text-slate-500">{doc.note}</span>}
      </div>

      <div className="flex items-center justify-between mb-2">
        <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5"><Paperclip size={13} /> {files.length} file{files.length === 1 ? '' : 's'}</div>
        <button type="button" onClick={() => inputRef.current?.click()}
          className="text-[12px] font-semibold text-[#f15a29] hover:underline flex items-center gap-1">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />} Add files
        </button>
        <input ref={inputRef} type="file" multiple accept="image/*,application/pdf" onChange={pick} className="hidden" />
      </div>

      <div className="space-y-2">
        {files.map(f => (
          <div key={f.id} className="flex items-center gap-3 border border-[var(--border)] rounded-xl p-2">
            <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-50 shrink-0 flex items-center justify-center">
              {isImg(f) && thumbs[f.id]
                ? <img src={thumbs[f.id]} alt={f.filename} className="w-full h-full object-cover" />
                : <FileText size={20} className="text-slate-400" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm text-slate-700 truncate">{f.filename}</div>
              {f.size ? <div className="text-[11px] text-slate-400">{Math.max(1, Math.round(f.size / 1024))} KB</div> : null}
            </div>
            <button onClick={() => view(f)} className="text-[12px] font-semibold text-[#f15a29] border border-[#f15a29] rounded-lg px-2.5 py-1 hover:bg-[var(--teal-soft)] inline-flex items-center gap-1 shrink-0"><Eye size={13} /> View</button>
            <button onClick={() => download(f)} className="text-slate-400 hover:text-slate-600 p-1 shrink-0" aria-label="Download"><Download size={15} /></button>
            <button onClick={() => delFile(f)} className="text-slate-300 hover:text-red-500 p-1 shrink-0" aria-label="Delete"><Trash2 size={15} /></button>
          </div>
        ))}
        {files.length === 0 && <div className="text-center text-slate-400 text-sm py-4">No files — add some above.</div>}
      </div>
    </Modal>
  )
}
