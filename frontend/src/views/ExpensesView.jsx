import { useEffect, useMemo, useState } from 'react'
import { Plus, Loader2, Trash2, Receipt, Paperclip, Search, User, Pencil } from 'lucide-react'
import { api } from '../api'
import { fmt, fmtDate, approxINR } from '../format'
import ExpenseModal from '../components/ExpenseModal'
import FilterBar from '../components/FilterBar'

const CAT_COLOR = {
  Food: '#f6b93b', Stay: '#15406e', Flights: '#0891b2', Visa: '#16a34a', Transport: '#f15a29',
  Activities: '#8b5cf6', Shopping: '#ec4899', Other: '#64748b', General: '#64748b',
}
const catColor = (c) => CAT_COLOR[c] || '#64748b'
const PERSON_COLORS = ['#f15a29', '#3b82f6', '#8b5cf6', '#ec4899', '#0ea5a3', '#f6b93b', '#ef4444']
const inr = (v) => `≈ ₹${Math.round(v || 0).toLocaleString('en-IN')}`

export default function ExpensesView({ trip, members, onChange, refreshKey, rates }) {
  const [rows, setRows] = useState(null)
  const [bal, setBal] = useState(null)
  const [modal, setModal] = useState(null)
  const [view, setView] = useState('txns')   // 'txns' | 'category' | 'spender'
  const [filters, setFilters] = useState({ spender: 'all', category: 'all', q: '' })
  const nameOf = (id) => members.find(m => m.id === id)?.display_name || '—'
  const toINR = (amt, ccy) => (rates?.[ccy] != null ? amt * rates[ccy] : 0)

  const load = () => api.expenses(trip.id).then(setRows).catch(() => setRows([]))
  useEffect(() => { load() }, [trip.id, refreshKey])
  useEffect(() => { api.balances(trip.id).then(setBal).catch(() => setBal(null)) }, [trip.id, refreshKey])

  const balMap = useMemo(
    () => Object.fromEntries((bal?.members || []).map(m => [m.member_id, m.approx_base])), [bal])

  const categories = useMemo(() => [...new Set((rows || []).map(e => e.category))].sort(), [rows])

  // "Paid by" filter should list only possible payers: members with Expense Share on,
  // plus anyone already recorded as a payer on an existing expense.
  const payerMembers = useMemo(() => {
    const payers = new Set((rows || []).map(e => e.paid_by_member_id))
    return members.filter(m => m.active && (m.in_splits !== 0 || payers.has(m.id)))
  }, [members, rows])

  // Per-person standing (trip-wide, not filtered): paid, share, net — ranked by paid.
  const total = (rows || []).reduce((s, e) => s + toINR(e.orig_amount, e.orig_currency), 0)
  const persons = useMemo(() => {
    const paid = {}, share = {}
    ;(rows || []).forEach(e => {
      paid[e.paid_by_member_id] = (paid[e.paid_by_member_id] || 0) + toINR(e.orig_amount, e.orig_currency)
      e.splits.forEach(s => { share[s.member_id] = (share[s.member_id] || 0) + toINR(s.computed_amount, e.orig_currency) })
    })
    return members.filter(m => m.active).map(m => ({
      id: m.id, name: m.display_name,
      paid: paid[m.id] || 0, share: share[m.id] || 0,
      net: balMap[m.id] ?? ((paid[m.id] || 0) - (share[m.id] || 0)),
    })).sort((a, b) => b.paid - a.paid)
  }, [rows, members, rates, balMap])

  // Filtered list (paid-by / category / search)
  const filtered = useMemo(() => {
    let r = rows || []
    if (filters.spender !== 'all') r = r.filter(e => e.paid_by_member_id === filters.spender)
    if (filters.category !== 'all') r = r.filter(e => e.category === filters.category)
    const q = filters.q.trim().toLowerCase()
    if (q) r = r.filter(e =>
      (e.description || '').toLowerCase().includes(q) ||
      (e.category || '').toLowerCase().includes(q) ||
      nameOf(e.paid_by_member_id).toLowerCase().includes(q))
    return r
  }, [rows, filters, members])

  const filteredTotal = filtered.reduce((s, e) => s + toINR(e.orig_amount, e.orig_currency), 0)

  // Grouped totals for the By-category / By-spender views (respect active filters).
  const groups = useMemo(() => {
    if (view === 'txns') return []
    const map = {}
    filtered.forEach(e => {
      const key = view === 'category' ? e.category : nameOf(e.paid_by_member_id)
      const m = map[key] || (map[key] = { key, total: 0, count: 0, byCcy: {} })
      m.total += toINR(e.orig_amount, e.orig_currency)
      m.count += 1
      m.byCcy[e.orig_currency] = (m.byCcy[e.orig_currency] || 0) + e.orig_amount
    })
    return Object.values(map).sort((a, b) => b.total - a.total)
  }, [filtered, view, rates, members])

  const del = async (e, ev) => {
    ev.stopPropagation()
    if (!confirm('Delete this expense?')) return
    await api.deleteExpense(trip.id, e.id); await load(); onChange?.()
  }
  const onSaved = async () => { setModal(null); await load(); onChange?.() }
  const canAdd = members.filter(m => m.active).length > 0

  return (
    <div className="space-y-4">
      {/* Keep the Paid-by / Category filters pinned below the header while the list scrolls. */}
      <div className="sticky z-20 pt-1 pb-2 bg-[#eef1f6]/85 backdrop-blur-sm" style={{ top: 'var(--app-header-h, 0px)' }}>
        <FilterBar members={payerMembers} categories={categories} value={filters} onChange={setFilters} />
      </div>
      {!canAdd && <p className="text-[12px] text-slate-400 text-center">Add people on the People tab first.</p>}

      {/* Per-person KPI cards — single row, horizontal scroll */}
      <div data-noswipe className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
        <div className="glass p-3 border-l-4 min-w-[158px] shrink-0" style={{ borderLeftColor: '#0d2b52' }}>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">Total spend</div>
          <div className="text-lg font-extrabold text-[#15406e] tnum mt-0.5 truncate">{inr(total)}</div>
          <div className="text-[11px] text-slate-400 truncate">{(rows || []).length} expense{(rows || []).length === 1 ? '' : 's'}</div>
        </div>
        {persons.map((p, i) => (
          <div key={p.id} className="glass p-3 border-l-4 min-w-[158px] shrink-0" style={{ borderLeftColor: PERSON_COLORS[i % PERSON_COLORS.length] }}>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">{p.name}</div>
            <div className="text-lg font-extrabold text-[#15406e] tnum mt-0.5 truncate">{inr(p.paid)}</div>
            <div className="text-[11px] text-slate-400 truncate">paid · share {inr(p.share)}</div>
            <div className="text-[11px] font-semibold truncate">
              {p.net > 0.5 ? <span className="text-emerald-600">gets {inr(p.net)}</span>
                : p.net < -0.5 ? <span className="text-red-500">owes {inr(-p.net)}</span>
                : <span className="text-slate-400">settled</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Transactions card: header (+ desktop add) + search + list */}
      <div className="glass p-4">
        <div className="mb-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-[#15406e]">Transactions</div>
              <div className="text-[12px] text-slate-400">{filtered.length} shown · {inr(filteredTotal)}</div>
            </div>
            <button onClick={() => canAdd && setModal('new')} disabled={!canAdd}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold
                         text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 shrink-0">
              <Plus size={16} /> Add expense
            </button>
          </div>
          <div className="relative mt-2.5">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))}
              placeholder="Search anything…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
          </div>
        </div>

        {/* View toggle */}
        <div className="flex rounded-lg bg-slate-100 p-0.5 mb-3 w-fit">
          {[['txns', 'Transactions'], ['category', 'By category'], ['spender', 'By spender']].map(([k, l]) => (
            <button key={k} onClick={() => setView(k)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold whitespace-nowrap transition-all
                ${view === k ? 'bg-white shadow-sm text-[#f15a29]' : 'text-slate-500 hover:text-slate-700'}`}>
              {l}
            </button>
          ))}
        </div>

        {view !== 'txns' ? (
          groups.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">Nothing to group yet.</div>
          ) : (
            <div className="space-y-2">
              {groups.map((g, i) => {
                const color = view === 'category' ? catColor(g.key) : PERSON_COLORS[i % PERSON_COLORS.length]
                const pct = filteredTotal > 0 ? Math.round((g.total / filteredTotal) * 100) : 0
                return (
                  <div key={g.key} className="border border-[var(--border)] rounded-xl px-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ background: color }} />
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-slate-700 text-sm truncate">{g.key}</div>
                        <div className="text-[11px] text-slate-400">{g.count} expense{g.count === 1 ? '' : 's'} · {pct}%</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-slate-800 tnum">{inr(g.total)}</div>
                        <div className="text-[11px] text-slate-400">
                          {Object.entries(g.byCcy).map(([c, v]) => fmt(v, c)).join(' · ')}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : rows === null ? (
          <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
        ) : filtered.length === 0 ? (
          <div className="p-8 flex flex-col items-center text-center text-slate-400">
            <Receipt size={24} className="text-[#f15a29] mb-2" />
            <p className="font-semibold text-slate-500">{rows.length ? 'No expenses match your filters' : 'No expenses yet'}</p>
            <p className="text-sm mt-1">{rows.length ? 'Try clearing a filter.' : 'Add the first one — a meal, a cab, the cruise.'}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(e => {
              const [day, mon] = fmtDate(e.spent_at).split(' ')
              return (
              <div key={e.id} onClick={() => setModal(e)}
                className="border border-[var(--border)] rounded-xl px-3 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-slate-50 transition-colors">
                <div className="shrink-0 w-9 text-center leading-none">
                  <div className="text-[15px] font-bold text-[#15406e] tnum">{day}</div>
                  <div className="text-[10px] font-semibold text-slate-400 uppercase mt-0.5">{mon}</div>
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
                    <span className="text-[11px] text-slate-400">split {e.splits.length}</span>
                    {e.created_by_name && e.created_by_name !== nameOf(e.paid_by_member_id) && (
                      <span className="text-[11px] text-slate-400">· added by {e.created_by_name}</span>
                    )}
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
                <div className="flex flex-col items-center shrink-0 -my-1">
                  <button onClick={(ev) => { ev.stopPropagation(); setModal(e) }} className="text-slate-300 hover:text-[#15406e] p-1" aria-label="Edit expense">
                    <Pencil size={15} />
                  </button>
                  <button onClick={(ev) => del(e, ev)} className="text-slate-300 hover:text-red-500 p-1" aria-label="Delete">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Mobile floating add button */}
      {canAdd && (
        <button onClick={() => setModal('new')}
          className="sm:hidden fixed bottom-5 right-5 z-30 w-14 h-14 rounded-full bg-[#f15a29] hover:bg-[#d94e1f]
                     text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
          aria-label="Add expense">
          <Plus size={26} />
        </button>
      )}

      {modal && (
        <ExpenseModal trip={trip} members={members}
          expense={modal === 'new' ? null : modal}
          onClose={() => setModal(null)} onSaved={onSaved} />
      )}
    </div>
  )
}
