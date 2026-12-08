import { useEffect, useRef, useState } from 'react'
import { Paperclip, FileText, Trash2, Loader2, Eye, X } from 'lucide-react'
import { api } from '../api'

const isImg = (mime, name = '') =>
  (mime || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(name)

// `expenseId` null = new expense: files are queued and bubbled up via onFilesQueued
// (the modal uploads them after it creates the expense). Otherwise upload immediately.
export default function Attachments({ trip, expenseId, onFilesQueued }) {
  const [items, setItems] = useState([])      // server-side attachments
  const [queued, setQueued] = useState([])    // File[] not yet uploaded
  const [thumbs, setThumbs] = useState({})    // id -> objectURL (images)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const inputRef = useRef(null)
  const urls = useRef([])

  const load = () => { if (expenseId) api.attachments(trip.id, expenseId).then(setItems).catch(() => {}) }
  useEffect(() => { load() }, [expenseId])

  // Build image thumbnails for server attachments (auth'd blob → object URL).
  useEffect(() => {
    let alive = true
    items.forEach(it => {
      if (isImg(it.mime, it.filename) && !thumbs[it.id]) {
        api.attachmentBlob(it.id).then(b => {
          if (!alive) return
          const u = URL.createObjectURL(b); urls.current.push(u)
          setThumbs(t => ({ ...t, [it.id]: u }))
        }).catch(() => {})
      }
    })
    return () => { alive = false }
  }, [items])

  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), [])

  const pick = async (e) => {
    const files = Array.from(e.target.files || [])
    if (inputRef.current) inputRef.current.value = ''
    if (!files.length) return
    setErr('')
    if (!expenseId) {
      const next = [...queued, ...files]
      setQueued(next); onFilesQueued?.(next)
      return
    }
    setBusy(true)
    try {
      const fd = new FormData(); files.forEach(f => fd.append('files', f))
      await api.uploadAttachments(trip.id, expenseId, fd)
      load()
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  const removeQueued = (i) => { const next = queued.filter((_, j) => j !== i); setQueued(next); onFilesQueued?.(next) }
  const del = async (it) => { await api.deleteAttachment(it.id); setItems(items.filter(x => x.id !== it.id)) }
  const view = async (it) => {
    try { const b = await api.attachmentBlob(it.id); window.open(URL.createObjectURL(b), '_blank') } catch {}
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
          <Paperclip size={13} /> Attachments
        </label>
        <button type="button" onClick={() => inputRef.current?.click()}
          className="text-[12px] font-semibold text-[#0ea5a3] hover:underline flex items-center gap-1">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />} Add files
        </button>
        <input ref={inputRef} type="file" multiple accept="image/*,application/pdf" onChange={pick} className="hidden" />
      </div>
      {err && <div className="text-[12px] text-red-600 mb-2">{err}</div>}

      {(items.length === 0 && queued.length === 0) ? (
        <p className="text-[12px] text-slate-400">PDF or images, up to 10 MB each.</p>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {items.map(it => (
            <div key={`s${it.id}`} className="relative group border border-[var(--border)] rounded-lg overflow-hidden bg-slate-50 aspect-square">
              {isImg(it.mime, it.filename) && thumbs[it.id] ? (
                <img src={thumbs[it.id]} alt={it.filename} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-1">
                  <FileText size={22} /><span className="text-[9px] truncate w-full text-center mt-1">{it.filename}</span>
                </div>
              )}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100">
                <button type="button" onClick={() => view(it)} className="bg-white/90 rounded-md p-1 text-slate-700" aria-label="View"><Eye size={14} /></button>
                <button type="button" onClick={() => del(it)} className="bg-white/90 rounded-md p-1 text-red-500" aria-label="Delete"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
          {queued.map((f, i) => (
            <div key={`q${i}`} className="relative border border-dashed border-[#0ea5a3]/50 rounded-lg overflow-hidden bg-[var(--teal-soft)] aspect-square">
              {f.type?.startsWith('image/') ? (
                <img src={URL.createObjectURL(f)} alt={f.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 p-1">
                  <FileText size={22} /><span className="text-[9px] truncate w-full text-center mt-1">{f.name}</span>
                </div>
              )}
              <button type="button" onClick={() => removeQueued(i)}
                className="absolute top-0.5 right-0.5 bg-white/90 rounded-md p-0.5 text-slate-600" aria-label="Remove"><X size={12} /></button>
              <span className="absolute bottom-0 inset-x-0 text-[8px] text-center bg-[#0ea5a3] text-white">pending</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
