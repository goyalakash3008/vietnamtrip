import { useEffect, useState } from 'react'
import { Loader2, Receipt, HandCoins, FileText, Activity as ActivityIcon, Eye, EyeOff } from 'lucide-react'
import { api } from '../api'
import { fmt } from '../format'

// UTC 'YYYY-MM-DD HH:MM:SS' (sqlite datetime('now')) -> Date in local time.
const toDate = (iso) => new Date(String(iso).replace(' ', 'T') + 'Z')

function relTime(iso) {
  if (!iso) return ''
  const s = Math.floor((Date.now() - toDate(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24); if (d < 7) return `${d}d ago`
  return toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function dayLabel(iso) {
  const d = toDate(iso), today = new Date()
  const y = new Date(); y.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short',
    year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
  })
}

// Build a one-line description for an activity row. For a delete row we merge in the
// original entry's detail (by key) so even old deletions — logged before we captured
// a title — read with the item's name/payer borrowed from its "added" entry.
function describe(a, nameOf, detailByKey = {}) {
  const base = a.action === 'delete' ? (detailByKey[`${a.entity}:${a.entity_id}`] || {}) : {}
  const d = { ...base, ...(a.detail || {}) }
  const amt = (d.amount != null && d.currency) ? fmt(d.amount, d.currency) : null
  const verb = a.action === 'create' ? 'added' : a.action === 'update' ? 'edited' : 'deleted'

  if (a.entity === 'settlement') {
    const from = nameOf(d.from), to = nameOf(d.to)
    if (a.action === 'delete') {
      return { icon: HandCoins, color: '#0891b2', actor: a.actor,
        text: <>removed a payment{from && to ? <> ({from} → {to})</> : null}</>, amount: amt }
    }
    return { icon: HandCoins, color: '#0891b2', actor: from || a.actor,
      text: <>paid <b>{to || 'someone'}</b></>, amount: amt }
  }
  if (a.entity === 'document') {
    const title = d.title || 'a document'
    return { icon: FileText, color: '#8b5cf6', actor: a.actor,
      text: <>{verb} <b>{title}</b>{d.type ? <> ({d.type})</> : null}</>, amount: null }
  }
  // expense
  const title = d.desc || 'an expense'
  return { icon: Receipt, color: '#f15a29', actor: a.actor,
    text: <>{verb} <b>{title}</b></>, amount: a.action === 'update' ? null : amt }
}

const FILTERS = [
  { key: 'all', label: 'All', color: '#15406e' },
  { key: 'expense', label: 'Expenses', color: '#f15a29' },
  { key: 'settlement', label: 'Settlements', color: '#0891b2' },
  { key: 'document', label: 'Documents', color: '#8b5cf6' },
]

export default function ActivityView({ trip, members, refreshKey }) {
  const [acts, setActs] = useState(null)
  const [filter, setFilter] = useState('all')
  const [hideDeleted, setHideDeleted] = useState(true)
  const nameOf = (id) => members.find(m => m.id === id)?.display_name || '—'

  useEffect(() => {
    api.activity(trip.id).then(setActs).catch(() => setActs([]))
  }, [trip.id, refreshKey])

  const keyOf = (a) => `${a.entity}:${a.entity_id}`
  // An item is "deleted" if any row for its key is a delete. originKeys = keys with a
  // surviving "added/edited" row; detailByKey lets a delete borrow the original title.
  const deletedKeys = new Set((acts || []).filter(a => a.action === 'delete').map(keyOf))
  const originKeys = new Set((acts || []).filter(a => a.action !== 'delete').map(keyOf))
  const detailByKey = {}
  const deleteInfoByKey = {}   // key -> { actor, at } of who deleted it and when (latest wins)
  for (const a of acts || []) {
    const k = keyOf(a)
    if (a.action === 'delete') { if (!deleteInfoByKey[k]) deleteInfoByKey[k] = { actor: a.actor, at: a.created_at } }
    else if (!detailByKey[k]) detailByKey[k] = a.detail || {}
  }

  const shown = (acts || []).filter(a => filter === 'all' || a.entity === filter)
  const visible = shown.filter(a => {
    const k = keyOf(a)
    if (!deletedKeys.has(k)) return true
    if (hideDeleted) return false                               // hide the whole add→delete churn
    if (a.action === 'delete' && originKeys.has(k)) return false // collapse into the struck-through original
    return true
  })

  // Group rows (already newest-first) by calendar day.
  const groups = []
  let curKey = null
  for (const a of visible) {
    const k = toDate(a.created_at).toDateString()
    if (k !== curKey) { groups.push({ label: dayLabel(a.created_at), items: [] }); curKey = k }
    groups[groups.length - 1].items.push(a)
  }

  const chips = (
    <div className="sticky z-30 flex items-center gap-2 py-2 bg-[#eef1f6]/90 backdrop-blur-sm"
      style={{ top: 'var(--app-header-h, 0px)' }}>
      <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
        {FILTERS.map(f => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className="px-3 py-1.5 rounded-full text-[12px] font-semibold border"
            style={filter === f.key
              ? { background: f.color, borderColor: f.color, color: '#fff' }
              : { borderColor: '#e2e8f0', color: '#64748b' }}>
            {f.label}
          </button>
        ))}
      </div>
      {deletedKeys.size > 0 && (
        <button onClick={() => setHideDeleted(v => !v)}
          title={hideDeleted ? 'Deleted items are hidden — tap to show them' : 'Showing deleted items — tap to hide'}
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border"
          style={hideDeleted
            ? { background: '#64748b', borderColor: '#64748b', color: '#fff' }
            : { borderColor: '#e2e8f0', color: '#64748b' }}>
          {hideDeleted ? <EyeOff size={12} /> : <Eye size={12} />} Deleted
        </button>
      )}
    </div>
  )

  if (acts === null) {
    return <div className="p-10 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
  }
  if (acts.length === 0) {
    return (
      <div className="glass p-10 flex flex-col items-center text-center text-slate-400">
        <ActivityIcon size={26} className="text-[#f15a29] mb-3" />
        <p className="font-semibold text-slate-500">No activity yet</p>
        <p className="text-sm mt-1 max-w-xs">Adding expenses, recording payments and filing documents will show up here.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {chips}
      {visible.length === 0 && (
        <div className="glass p-8 text-center text-slate-400 text-sm">
          {shown.length === 0 ? 'No activity in this filter.' : 'Only deleted items here — tap “Deleted” to show them.'}
        </div>
      )}
      {groups.map((g, gi) => (
        <div key={gi}>
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1.5 px-1">{g.label}</div>
          <div className="glass divide-y divide-[var(--border)]">
            {g.items.map(a => {
              const info = describe(a, nameOf, detailByKey)
              // A surviving "added/edited" row whose item was later deleted: strike it + badge.
              const struck = a.action !== 'delete' && deletedKeys.has(keyOf(a))
              const del = struck ? deleteInfoByKey[keyOf(a)] : null
              return (
                <div key={a.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ background: struck ? '#cbd5e1' : info.color }}>
                    <info.icon size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm leading-snug flex items-center gap-1.5 flex-wrap">
                      <span className={struck ? 'text-slate-400 line-through' : 'text-slate-700'}>
                        <b className={struck ? '' : 'text-slate-800'}>{info.actor}</b> {info.text}
                      </span>
                      {struck && (
                        <span className="text-[9px] font-bold uppercase tracking-wide text-red-500 bg-red-50 px-1.5 py-0.5 rounded">Deleted</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {del
                        ? <>Deleted by <span className="font-semibold text-slate-500">{del.actor}</span> · {relTime(del.at)}</>
                        : relTime(a.created_at)}
                    </div>
                  </div>
                  {info.amount && (
                    <div className={`text-sm font-semibold tnum shrink-0 ${struck ? 'text-slate-400 line-through' : 'text-slate-600'}`}>{info.amount}</div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
