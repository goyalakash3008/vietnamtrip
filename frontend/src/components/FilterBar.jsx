import { RotateCcw } from 'lucide-react'

const PERIODS = [
  ['all', 'All'],
  ['this', 'This month'],
  ['last', 'Last month'],
  ['3m', 'Last 3M'],
]

// Hisaab-style controls row: Period segmented · Spender chips · Category select · Reset.
export default function FilterBar({ members, categories, value, onChange }) {
  const set = (patch) => onChange({ ...value, ...patch })
  const active = (v) => v.period !== 'all' || v.spender !== 'all' || v.category !== 'all' || v.q

  return (
    <div className="glass p-3 flex flex-wrap items-center gap-x-5 gap-y-3">
      {/* Period */}
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Period</span>
        <div className="flex rounded-lg bg-slate-100 p-0.5">
          {PERIODS.map(([k, label]) => (
            <button key={k} onClick={() => set({ period: k })}
              className={`px-2.5 py-1 rounded-md text-[12px] font-semibold whitespace-nowrap transition-all
                ${value.period === k ? 'bg-[#15406e] text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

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

      {active(value) && (
        <button onClick={() => onChange({ period: 'all', spender: 'all', category: 'all', q: '' })}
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
