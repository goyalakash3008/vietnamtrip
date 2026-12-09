import { useEffect, useRef, useState } from 'react'
import { Plus, Loader2, Trash2, Eye, FileText, FolderOpen, User, Search, Pencil } from 'lucide-react'
import { api } from '../api'
import { docType } from '../docTypes'
import DocumentModal from '../components/DocumentModal'
import DocumentDetailModal from '../components/DocumentDetailModal'

const isImg = (f) => (f.mime || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.filename || '')

export default function DocumentsView({ trip, members }) {
  const [docs, setDocs] = useState(null)
  const [modal, setModal] = useState(false)
  const [detail, setDetail] = useState(null)
  const [editing, setEditing] = useState(null)
  const [thumbs, setThumbs] = useState({})
  const [q, setQ] = useState('')
  const urls = useRef([])

  const load = () => api.documents(trip.id).then(setDocs).catch(() => setDocs([]))
  useEffect(() => { load() }, [trip.id])

  const filtered = (docs || []).filter(d => {
    const s = q.trim().toLowerCase()
    if (!s) return true
    return (d.title || '').toLowerCase().includes(s)
      || (d.doc_type || '').toLowerCase().includes(s)
      || (d.member_name || '').toLowerCase().includes(s)
      || (d.note || '').toLowerCase().includes(s)
      || (d.files || []).some(f => (f.filename || '').toLowerCase().includes(s))
  })

  // Build image thumbnails (auth'd blob → object URL).
  useEffect(() => {
    let alive = true
    ;(docs || []).forEach(d => d.files.forEach(f => {
      if (isImg(f) && !thumbs[f.id]) {
        api.docFileBlob(f.id).then(b => {
          if (!alive) return
          const u = URL.createObjectURL(b); urls.current.push(u)
          setThumbs(t => ({ ...t, [f.id]: u }))
        }).catch(() => {})
      }
    }))
    return () => { alive = false }
  }, [docs])
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), [])

  const view = async (f) => {
    try { const b = await api.docFileBlob(f.id); window.open(URL.createObjectURL(b), '_blank') } catch {}
  }
  const delFile = async (f) => { await api.deleteDocFile(f.id); load() }
  const delDoc = async (d) => { if (confirm(`Delete "${d.title}" and its files?`)) { await api.deleteDocument(d.id); load() } }
  const onSaved = () => { setModal(false); load() }

  return (
    <div className="space-y-4">
      <div className="glass p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-bold text-[#15406e]">Documents</div>
            <div className="text-[12px] text-slate-400">
              Tickets, visas, passports, vouchers{docs ? ` · ${filtered.length} of ${docs.length}` : ''}
            </div>
          </div>
          <button onClick={() => setModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] shrink-0">
            <Plus size={16} /> Add document
          </button>
        </div>
        <div className="relative mt-2.5">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search anything…"
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
        </div>
      </div>

      {docs === null ? (
        <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
      ) : docs.length === 0 ? (
        <div className="glass p-10 flex flex-col items-center text-center text-slate-400">
          <FolderOpen size={26} className="text-[#f15a29] mb-3" />
          <p className="font-semibold text-slate-500">No documents yet</p>
          <p className="text-sm mt-1 max-w-xs">Add flight tickets, visas, passports, hotel vouchers and attraction tickets here.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass p-8 text-center text-slate-400 text-sm">No documents match your search.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map(d => {
            const t = docType(d.doc_type)
            return (
              <div key={d.id} onClick={() => setDetail(d)}
                className="glass p-3 cursor-pointer hover:shadow-md transition-shadow">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0" style={{ background: t.color }}>
                    <t.icon size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-700 text-sm truncate">{d.title}</div>
                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                      <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md" style={{ background: `${t.color}1f`, color: t.color }}>{d.doc_type}</span>
                      {d.member_name && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 inline-flex items-center gap-1"><User size={10} />{d.member_name}</span>
                      )}
                      {d.note && <span className="text-[11px] text-slate-400 truncate">{d.note}</span>}
                    </div>
                  </div>
                  {/* Compact thumbnails inline on the right (desktop); tap any to view */}
                  {d.files.length > 0 && (
                    <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                      {d.files.slice(0, 3).map(f => (
                        <div key={f.id} onClick={(e) => { e.stopPropagation(); view(f) }}
                          className="relative w-10 h-10 border border-[var(--border)] rounded-lg overflow-hidden bg-slate-50 cursor-pointer hover:border-[#f15a29]" title={f.filename}>
                          {isImg(f) && thumbs[f.id]
                            ? <img src={thumbs[f.id]} alt={f.filename} className="w-full h-full object-cover" />
                            : <div className="w-full h-full flex items-center justify-center text-slate-400"><FileText size={16} /></div>}
                        </div>
                      ))}
                      {d.files.length > 3 && <span className="text-[11px] text-slate-400 font-semibold">+{d.files.length - 3}</span>}
                    </div>
                  )}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button onClick={(e) => { e.stopPropagation(); view(d.files[0]) }} disabled={!d.files.length}
                      className="text-[12px] font-semibold text-[#f15a29] border border-[#f15a29] rounded-lg px-2.5 py-1 hover:bg-[var(--teal-soft)] disabled:opacity-40 inline-flex items-center gap-1" aria-label="View">
                      <Eye size={13} /> View
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); setEditing(d) }} className="text-slate-300 hover:text-[#15406e] p-1" aria-label="Edit document"><Pencil size={14} /></button>
                    <button onClick={(e) => { e.stopPropagation(); delDoc(d) }} className="text-slate-300 hover:text-red-500 p-1" aria-label="Delete document"><Trash2 size={14} /></button>
                  </div>
                </div>

                {/* Mobile: thumbnails on their own compact row */}
                {d.files.length > 0 && (
                  <div className="flex sm:hidden flex-wrap gap-1.5 mt-2">
                    {d.files.map(f => (
                      <div key={f.id} onClick={(e) => { e.stopPropagation(); view(f) }}
                        className="relative w-12 h-12 border border-[var(--border)] rounded-lg overflow-hidden bg-slate-50 cursor-pointer hover:border-[#f15a29]" title={f.filename}>
                        {isImg(f) && thumbs[f.id] ? (
                          <img src={thumbs[f.id]} alt={f.filename} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400"><FileText size={18} /></div>
                        )}
                        <div className="absolute bottom-0.5 right-0.5 bg-white/90 rounded p-0.5 text-slate-700 shadow-sm"><Eye size={10} /></div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Mobile floating add button */}
      <button onClick={() => setModal(true)}
        className="sm:hidden fixed bottom-5 right-5 z-30 w-14 h-14 rounded-full bg-[#f15a29] hover:bg-[#d94e1f] text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
        aria-label="Add document">
        <Plus size={26} />
      </button>

      {modal && <DocumentModal trip={trip} members={members} onClose={() => setModal(false)} onSaved={onSaved} />}
      {editing && <DocumentModal trip={trip} members={members} doc={editing}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
      {detail && <DocumentDetailModal trip={trip} doc={detail} onClose={() => setDetail(null)} onChanged={load} />}
    </div>
  )
}
