import { useEffect, useState } from 'react'
import { Plus, Loader2, Trash2, Eye, FolderOpen, Search, Pencil } from 'lucide-react'
import { api } from '../api'
import { docType, DOC_TYPES } from '../docTypes'
import DocumentModal from '../components/DocumentModal'
import DocumentDetailModal from '../components/DocumentDetailModal'

const PERSON_COLORS = ['#f15a29', '#3b82f6', '#8b5cf6', '#ec4899', '#0ea5a3', '#f6b93b', '#ef4444']
const personColor = (id) => PERSON_COLORS[Math.abs(id) % PERSON_COLORS.length]
const initials = (name) => (name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()

export default function DocumentsView({ trip, members }) {
  const [docs, setDocs] = useState(null)
  const [modal, setModal] = useState(false)
  const [detail, setDetail] = useState(null)
  const [editing, setEditing] = useState(null)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')

  const load = () => api.documents(trip.id).then(setDocs).catch(() => setDocs([]))
  useEffect(() => { load() }, [trip.id])

  const presentTypes = DOC_TYPES.filter(t => (docs || []).some(d => d.doc_type === t.key))

  const filtered = (docs || []).filter(d => {
    if (cat !== 'all' && d.doc_type !== cat) return false
    const s = q.trim().toLowerCase()
    if (!s) return true
    return (d.title || '').toLowerCase().includes(s)
      || (d.doc_type || '').toLowerCase().includes(s)
      || (d.member_name || '').toLowerCase().includes(s)
      || (d.note || '').toLowerCase().includes(s)
      || (d.files || []).some(f => (f.filename || '').toLowerCase().includes(s))
  })

  const view = async (f) => {
    try { const b = await api.docFileBlob(f.id); window.open(URL.createObjectURL(b), '_blank') } catch {}
  }
  const delDoc = async (d) => { if (confirm(`Delete "${d.title}" and its files?`)) { await api.deleteDocument(d.id); load() } }
  const onSaved = () => { setModal(false); load() }

  return (
    <div className="space-y-4">
      <div className="glass p-4">
        <div className="flex items-center gap-3">
          <div className="shrink-0">
            <div className="font-bold text-[#15406e] leading-tight">Documents</div>
            <div className="text-[12px] text-slate-400">{docs ? `${filtered.length} of ${docs.length}` : '…'}</div>
          </div>
          <div className="relative flex-1 min-w-0">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
          </div>
          <button onClick={() => setModal(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] shrink-0">
            <Plus size={16} /> Add document
          </button>
        </div>
        {presentTypes.length > 1 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            <button onClick={() => setCat('all')}
              className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border ${cat === 'all'
                ? 'border-[#15406e] bg-[var(--navy-light)] text-[#15406e]' : 'border-slate-200 text-slate-500'}`}>
              All
            </button>
            {presentTypes.map(t => (
              <button key={t.key} onClick={() => setCat(c => c === t.key ? 'all' : t.key)}
                className="px-3 py-1.5 rounded-full text-[12px] font-semibold border inline-flex items-center gap-1.5"
                style={cat === t.key
                  ? { background: t.color, borderColor: t.color, color: '#fff' }
                  : { borderColor: '#e2e8f0', color: '#64748b' }}>
                <t.icon size={13} /> {t.key}
              </button>
            ))}
          </div>
        )}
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
        <div className="glass p-8 text-center text-slate-400 text-sm">No documents match your filter.</div>
      ) : (
        <div className="space-y-2.5">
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
                      {d.members?.map(m => (
                        <span key={m.id} title={m.name}
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-md text-white"
                          style={{ background: personColor(m.id) }}>{initials(m.name)}</span>
                      ))}
                      {d.note && <span className="text-[11px] text-slate-400 truncate">{d.note}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button onClick={(e) => { e.stopPropagation(); view(d.files[0]) }} disabled={!d.files.length}
                      className="text-[12px] font-semibold text-[#f15a29] border border-[#f15a29] rounded-lg px-2.5 py-1 hover:bg-[var(--teal-soft)] disabled:opacity-40 inline-flex items-center gap-1" aria-label="View">
                      <Eye size={13} /> View
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); setEditing(d) }} className="text-slate-300 hover:text-[#15406e] p-1" aria-label="Edit document"><Pencil size={14} /></button>
                    <button onClick={(e) => { e.stopPropagation(); delDoc(d) }} className="text-slate-300 hover:text-red-500 p-1" aria-label="Delete document"><Trash2 size={14} /></button>
                  </div>
                </div>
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
