import { useEffect, useMemo, useState } from 'react'
import { Plus, Loader2, Trash2, Receipt, Paperclip, Search, User } from 'lucide-react'
import { api } from '../api'
import { fmt, fmtDate, approxINR } from '../format'
import ExpenseModal from '../components/ExpenseModal'
import FilterBar from '../components/FilterBar'

const CAT_COLOR = {
  Food: '#f6b93b', Stay: '#15406e', Transport: '#f15a29',
  Activities: '#8b5cf6', Shopping: '#ec4899', Other: '#64748b', General: '#64748b',
}
const catColor = (c) => CAT_COLOR[c] || '#64748b'

function inPeriod(iso, period) {
  if (!iso || period === 'all') return true
  const d = new Date(iso + 'T00:00:00'), now = new Date()
  if (period === 'this') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
  if (period === 'last') {
    const m = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    return d.getFullYear() === m.getFullYear() && d.getMonth() === m.getMonth()
  }
  if (period === '3m') { const c = new Date(now); c.setMonth(c.getMonth() - 3); return d >= c }
  return true
}

export default function ExpensesView({ trip, members, onChange, refreshKey, rates }) {
  const [rows, setRows] = useState(null)
  const [modal, setModal] = useState(null)
  const [filters, setFilters] = useState({ period: 'all', spender: 'all', category: 'all', q: '' })
  const nameOf = (id) => members.find(m => m.id === id)?.display_name || '—'
  const toINR = (amt, ccy) => (rates?.[ccy] != null ? amt * rates[ccy] : 0)

  const load = () => api.expenses(trip.id).then(setRows).catch(() => setRows([]))
  useEffect(() => { load() }, [trip.id, refreshKey])

  const categories = useMemo(
    () => [...new Set((rows || []).map(e => e.category))].sort(), [rows])

  const filtered = useMemo(() => {
    let r = rows || []
    r = r.filter(e => inPeriod(e.spent_at, filters.period))
    if (filters.spender !== 'all') r = r.filter(e => e.paid_by_member_id === filters.spender)
    if (filters.category !== 'all') r = r.filter(e => e.category === filters.category)
    const q = filters.q.trim().toLowerCase()
    if (q) r = r.filter(e =>
      (e.description || '').toLowerCase().includes(q) ||
      (e.category || '').toLowerCase().includes(q) ||
      nameOf(e.paid_by_member_id).toLowerCase().includes(q))
    return r
  }, [rows, filters, members])

  const kpi = useMemo(() => {
    const total = filtered.reduce((s, e) => s + toINR(e.orig_amount, e.orig_currency), 0)
    const byCat = {}
    filtered.forEach(e => { byCat[e.category] = (byCat[e.category] || 0) + toINR(e.orig_amount, e.orig_currency) })
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0]
    return { total, n: filtered.length, avg: filtered.length ? total / filtered.length : 0, topCat: top?.[0], topVal: top?.[1] || 0 }
  }, [filtered, rates])

  const del = async (e, ev) => {
    ev.stopPropagation()
    if (!confirm('Delete this expense?')) return
    await api.deleteExpense(trip.id, e.id); await load(); onChange?.()
  }
  const onSaved = async () => { setModal(null); await load(); onChange?.() }
  const canAdd = members.filter(m => m.active).length > 0
  const inr = (v) => `≈ ₹${Math.round(v).toLocaleString('en-IN')}`

  return (
    <div className="space-y-4">
      <FilterBar members={members} categories={categories} value={filters} onChange={setFilters} />

      {/* KPI overview — scrolls on mobile, grid on desktop */}
      <div className="grid grid-flow-col auto-cols-[44%] gap-3 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1
                      sm:mx-0 sm:px-0 sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible">
        <Kpi label="Total spent" value={inr(kpi.total)} sub={`${kpi.n} expense${kpi.n === 1 ? '' : 's'}`} color="#15406e" />
        <Kpi label="Transactions" value={kpi.n} sub="in view" color="#f15a29" />
        <Kpi label="Avg / expense" value={inr(kpi.avg)} sub="across currencies" color="#3b82f6" />
        <Kpi label="Top category" value={kpi.topCat || '—'} sub={kpi.topCat ? inr(kpi.topVal) : ''} color="#8b5cf6" />
      </div>

      <button onClick={() => canAdd && setModal('new')} disabled={!canAdd}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold
                   text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 shadow-sm">
        <Plus size={18} /> Add expense
      </button>
      {!canAdd && <p className="text-[12px] text-slate-400 text-center">Add people on the People tab first.</p>}

      {/* Transactions card: header + search + list */}
      <div className="glass p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <div className="font-bold text-[#15406e]">Transactions</div>
            <div className="text-[12px] text-slate-400">{filtered.length} shown · {inr(kpi.total)}</div>
          </div>
          <div className="relative w-40 sm:w-64">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))}
              placeholder="Search anything…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
          </div>
        </div>

        {rows === null ? (
          <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
        ) : filtered.length === 0 ? (
          <div className="p-8 flex flex-col items-center text-center text-slate-400">
            <Receipt size={24} className="text-[#f15a29] mb-2" />
            <p className="font-semibold text-slate-500">{rows.length ? 'No expenses match your filters' : 'No expenses yet'}</p>
            <p className="text-sm mt-1">{rows.length ? 'Try clearing a filter.' : 'Add the first one — a meal, a cab, the cruise.'}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(e => (
              <div key={e.id} onClick={() => setModal(e)}
                className="border border-[var(--border)] rounded-xl px-3 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-slate-50 transition-colors">
                <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white shrink-0"
                  style={{ background: catColor(e.category) }}>
                  <Receipt size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-700 text-sm truncate">{e.description || e.category}</div>
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md"
                      style={{ background: `${catColor(e.category)}1f`, color: catColor(e.category) }}>
                      {e.category}
                    </span>
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 inline-flex items-center gap-1">
                      <User size={10} /> {nameOf(e.paid_by_member_id)}
                    </span>
                    <span className="text-[11px] text-slate-400">{fmtDate(e.spent_at)} · split {e.splits.length}</span>
                    {e.attachment_count > 0 && (
                      <span className="text-[11px] text-slate-500 inline-flex items-center gap-0.5"><Paperclip size={10} />{e.attachment_count}</span>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-slate-800 tnum">{fmt(e.orig_amount, e.orig_currency)}</div>
                  <div className="text-[11px] text-slate-400">
                    {e.orig_currency === 'INR' ? 'INR' : (approxINR(e.orig_amount, e.orig_currency, rates) || e.orig_currency)}
                  </div>
                </div>
                <button onClick={(ev) => del(e, ev)} className="text-slate-300 hover:text-red-500 p-1 shrink-0" aria-label="Delete">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {modal && (
        <ExpenseModal trip={trip} members={members}
          expense={modal === 'new' ? null : modal}
          onClose={() => setModal(null)} onSaved={onSaved} />
      )}
    </div>
  )
}

function Kpi({ label, value, sub, color }) {
  return (
    <div className="glass p-3.5 border-l-4" style={{ borderLeftColor: color }}>
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 truncate">{label}</div>
      <div className="text-lg font-extrabold text-[#15406e] tnum mt-0.5 truncate">{value}</div>
      {sub && <div className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</div>}
    </div>
  )
}
