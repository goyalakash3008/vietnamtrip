import { RotateCcw } from 'lucide-react'

// Hisaab-style controls row: Spender chips · Category select · Reset.
export default function FilterBar({ members, categories, value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch })
  const active = value.spender !== 'all' || value.category !== 'all' || value.q

  return (
    <div className="glass p-3 flex flex-wrap items-center gap-x-5 gap-y-3">
      {/* Spender */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Paid by</span>
        <div className="flex flex-wrap gap-1">
          <Chip on={value.spender === 'all'} onClick={() => set({ spender: 'all' })}>All</Chip>
          {members.filter(m => m.active).map(m => (
            <Chip key={m.id} on={value.spender === m.id} onClick={() => set({ spender: m.id })}>{m.display_name}</Chip>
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

function Chip({ on, onClick, children }) {
  return (
    <button onClick={onClick}
      className={`px-2.5 py-1 rounded-full text-[12px] font-semibold border whitespace-nowrap transition-all
        ${on ? 'border-[#f15a29] bg-[var(--teal-soft)] text-[#f15a29]' : 'border-slate-200 text-slate-500 hover:border-slate-300'}`}>
      {children}
    </button>
  )
}
