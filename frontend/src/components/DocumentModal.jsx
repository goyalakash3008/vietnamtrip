import { useState } from 'react'
import { Loader2, Paperclip, X, FileText } from 'lucide-react'
import Modal from './Modal'
import { api } from '../api'
import { DOC_TYPES } from '../docTypes'

export default function DocumentModal({ trip, members, doc, onClose, onSaved }) {
  const editing = !!doc
  const active = members.filter(m => m.active)
  // Who can hold a document: travellers, plus anyone already assigned to THIS document
  // (so editing never silently drops a member who was later switched off).
  const assigned = new Set(doc?.members?.map(m => m.id) || (doc?.member_id ? [doc.member_id] : []))
  const travellers = active.filter(m => m.is_traveller !== 0 || assigned.has(m.id))
  const [title, setTitle] = useState(doc?.title || '')
  const [type, setType] = useState(doc?.doc_type || 'Flight ticket')
  // [] = whole trip ("All"); otherwise the specific members this document belongs to.
  const [memberIds, setMemberIds] = useState(
    doc?.members?.length ? doc.members.map(m => m.id) : (doc?.member_id ? [doc.member_id] : []))
  const [note, setNote] = useState(doc?.note || '')
  const toggleMember = (id) => setMemberIds(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const pick = (e) => { setFiles(prev => [...prev, ...Array.from(e.target.files || [])]); e.target.value = '' }
  const removeFile = (i) => setFiles(files.filter((_, j) => j !== i))

  const save = async () => {
    if (!title.trim()) return setErr('Enter a title')
    setBusy(true); setErr('')
    try {
      if (editing) {
        await api.updateDocument(trip.id, doc.id, {
          title: title.trim(), doc_type: type,
          member_ids: memberIds, note: note.trim(),
        })
      } else {
        const fd = new FormData()
        fd.append('title', title.trim())
        fd.append('doc_type', type)
        fd.append('member_ids', JSON.stringify(memberIds))
        if (note.trim()) fd.append('note', note.trim())
        files.forEach(f => fd.append('files', f))
        await api.addDocument(trip.id, fd)
      }
      onSaved?.()
    } catch (e) { setErr(e.message); setBusy(false) }
  }

  const inputCls = "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40"

  return (
    <Modal title={editing ? 'Edit document' : 'Add document'} onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
          <button onClick={save} disabled={busy || !title.trim()}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center gap-2">
            {busy && <Loader2 size={15} className="animate-spin" />} Save
          </button>
        </div>
      }>
      {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{err}</div>}

      <label className="block text-xs font-semibold text-slate-500 mb-1">Title</label>
      <input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. SGN → DAD flight, Akash"
        className={inputCls + ' mb-3'} />

      <label className="block text-xs font-semibold text-slate-500 mb-1">Type</label>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {DOC_TYPES.map(t => (
          <button key={t.key} onClick={() => setType(t.key)}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border inline-flex items-center gap-1.5 ${type === t.key
              ? 'text-white' : 'border-slate-200 text-slate-500'}`}
            style={type === t.key ? { background: t.color, borderColor: t.color } : {}}>
            <t.icon size={13} /> {t.short}
          </button>
        ))}
      </div>

      <label className="block text-xs font-semibold text-slate-500 mb-1">Whose (optional)</label>
      <div className="flex flex-wrap gap-1.5 mb-3">
        <button type="button" onClick={() => setMemberIds([])}
          className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border ${memberIds.length === 0
            ? 'border-[#15406e] bg-[var(--navy-light)] text-[#15406e]' : 'border-slate-200 text-slate-500'}`}>
          All (whole trip)
        </button>
        {travellers.map(m => {
          const on = memberIds.includes(m.id)
          return (
            <button key={m.id} type="button" onClick={() => toggleMember(m.id)}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border ${on
                ? 'border-[#f15a29] bg-[var(--teal-soft)] text-[#f15a29]' : 'border-slate-200 text-slate-500'}`}>
              {m.display_name}
            </button>
          )
        })}
      </div>

      <label className="block text-xs font-semibold text-slate-500 mb-1">Note (optional)</label>
      <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. PNR, check-in time"
        className={inputCls + (editing ? '' : ' mb-4')} />

      {!editing && (
        <>
          <label className="block text-xs font-semibold text-slate-500 mb-2">Files (PDF or images)</label>
          <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-200 text-sm font-semibold text-slate-500 cursor-pointer hover:border-[#f15a29] hover:text-[#f15a29]">
            <Paperclip size={16} /> Choose files
            <input type="file" multiple accept="image/*,application/pdf" onChange={pick} className="hidden" />
          </label>
          {files.length > 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-2">
              {files.map((f, i) => (
                <div key={i} className="relative border border-[var(--border)] rounded-lg overflow-hidden bg-slate-50 aspect-square">
                  {f.type?.startsWith('image/') ? (
                    <img src={URL.createObjectURL(f)} alt={f.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-1">
                      <FileText size={22} /><span className="text-[9px] truncate w-full text-center mt-1">{f.name}</span>
                    </div>
                  )}
                  <button type="button" onClick={() => removeFile(i)}
                    className="absolute top-0.5 right-0.5 bg-white/90 rounded-md p-0.5 text-slate-600" aria-label="Remove"><X size={12} /></button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  )
}
