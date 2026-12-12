import { RotateCcw } from 'lucide-react'

// Compact chip labels: first name only, disambiguated by a surname initial (then the
// full name) when two people share a first name — saves horizontal space.
function shortNames(members) {
  const first = (m) => ((m.display_name || '').trim().split(/\s+/)[0] || m.display_name || '')
  const firstCount = {}
  members.forEach(m => { const f = first(m); firstCount[f] = (firstCount[f] || 0) + 1 })
  const cand = {}
  members.forEach(m => {
    const parts = (m.display_name || '').trim().split(/\s+/)
    cand[m.id] = (firstCount[first(m)] > 1 && parts[1]) ? `${parts[0]} ${parts[1][0].toUpperCase()}` : first(m)
  })
  const candCount = {}
  Object.values(cand).forEach(v => { candCount[v] = (candCount[v] || 0) + 1 })
  const map = {}
  members.forEach(m => { map[m.id] = candCount[cand[m.id]] > 1 ? m.display_name : cand[m.id] })
  return map
}

// Hisaab-style controls row: Spender chips · Category select · Reset.
export default function FilterBar({ members, categories, value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch })
  const active = value.spender !== 'all' || value.category !== 'all' || value.q
  const shownMembers = members.filter(m => m.active)
  const labels = shortNames(shownMembers)

  return (
    <div className="glass p-3 flex flex-wrap items-center gap-x-5 gap-y-3">
      {/* Spender */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Paid by</span>
        <div className="flex flex-wrap gap-1">
          {shownMembers.map(m => (
            <Chip key={m.id} on={value.spender === m.id} title={m.display_name}
              onClick={() => set({ spender: value.spender === m.id ? 'all' : m.id })}>{labels[m.id]}</Chip>
          ))}
        </div>
      </div>

      {/* Category */}
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Category</span>
        <select value={value.category} onChange={e => set({ category: e.target.value })}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[12px] font-semibold text-slate-600 bg-white">
          <option value="all">All</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {active && (
        <button onClick={() => onChange({ spender: 'all', category: 'all', q: '' })}
          className="ml-auto flex items-center gap-1 text-[12px] font-semibold text-[#f15a29] hover:underline">
          <RotateCcw size={13} /> Reset
        </button>
      )}
    </div>
  )
}

function Chip({ on, onClick, children, title }) {
  return (
    <button onClick={onClick} title={title}
      className={`px-2.5 py-1 rounded-full text-[12px] font-semibold border whitespace-nowrap transition-all
        ${on ? 'border-[#f15a29] bg-[var(--teal-soft)] text-[#f15a29]' : 'border-slate-200 text-slate-500 hover:border-slate-300'}`}>
      {children}
    </button>
  )
}
