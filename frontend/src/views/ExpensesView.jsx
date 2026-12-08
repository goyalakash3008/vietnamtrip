import { useEffect, useState } from 'react'
import { Plus, Loader2, Trash2, Receipt, Paperclip } from 'lucide-react'
import { api } from '../api'
import { fmt, fmtDate, approxINR } from '../format'
import ExpenseModal from '../components/ExpenseModal'
import TripSummary from '../components/TripSummary'

const CAT_COLOR = {
  Food: '#f6b93b', Stay: '#15406e', Transport: '#f15a29',
  Activities: '#8b5cf6', Shopping: '#ec4899', Other: '#64748b', General: '#64748b',
}

export default function ExpensesView({ trip, members, onChange, refreshKey, rates }) {
  const [rows, setRows] = useState(null)
  const [modal, setModal] = useState(null)   // 'new' | expense object
  const nameOf = (id) => members.find(m => m.id === id)?.display_name || '—'

  const load = () => api.expenses(trip.id).then(setRows).catch(() => setRows([]))
  useEffect(() => { load() }, [trip.id])

  const del = async (e, ev) => {
    ev.stopPropagation()
    if (!confirm('Delete this expense?')) return
    await api.deleteExpense(trip.id, e.id); await load(); onChange?.()
  }

  const onSaved = async () => { setModal(null); await load(); onChange?.() }
  const canAdd = members.filter(m => m.active).length > 0

  return (
    <div className="space-y-3">
      <TripSummary trip={trip} refreshKey={refreshKey} />
      <button onClick={() => canAdd && setModal('new')} disabled={!canAdd}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold
                   text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 shadow-sm">
        <Plus size={18} /> Add expense
      </button>
      {!canAdd && <p className="text-[12px] text-slate-400 text-center">Add people on the People tab first.</p>}

      {rows === null && <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>}

      {rows?.length === 0 && (
        <div className="glass p-10 flex flex-col items-center text-center text-slate-400">
          <Receipt size={26} className="text-[#f15a29] mb-3" />
          <p className="font-semibold text-slate-500">No expenses yet</p>
          <p className="text-sm mt-1">Add the first one — a meal, a cab, the cruise.</p>
        </div>
      )}

      <div className="space-y-2">
        {rows?.map(e => (
          <div key={e.id} onClick={() => setModal(e)}
            className="glass px-4 py-3 flex items-center gap-3 cursor-pointer hover:shadow-md transition-shadow">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ background: CAT_COLOR[e.category] || CAT_COLOR.Other }}>
              <Receipt size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-700 text-sm truncate">
                {e.description || e.category}
              </div>
              <div className="text-[12px] text-slate-400 truncate">
                {nameOf(e.paid_by_member_id)} paid · {fmtDate(e.spent_at)} · split {e.splits.length} ways
                {e.attachment_count > 0 && <span className="inline-flex items-center gap-0.5 ml-1"><Paperclip size={10} />{e.attachment_count}</span>}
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

      {modal && (
        <ExpenseModal trip={trip} members={members}
          expense={modal === 'new' ? null : modal}
          onClose={() => setModal(null)} onSaved={onSaved} />
      )}
    </div>
  )
}
