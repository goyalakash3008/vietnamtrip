import { useEffect, useState } from 'react'
import { Loader2, ArrowRight, Plus, Trash2, HandCoins, CheckCircle2 } from 'lucide-react'
import { api } from '../api'
import { fmt, fmtDate, approxINR } from '../format'
import SettlementModal from '../components/SettlementModal'

export default function SettleView({ trip, members, rates, refreshKey, onChange }) {
  const [bal, setBal] = useState(null)
  const [history, setHistory] = useState(null)
  const [modal, setModal] = useState(null)   // null | {} | prefill object

  const load = () => {
    api.balances(trip.id).then(setBal).catch(() => setBal({ owes: [], rates: {} }))
    api.settlements(trip.id).then(setHistory).catch(() => setHistory([]))
  }
  useEffect(() => { load() }, [trip.id, refreshKey])

  const onSaved = () => { setModal(null); load(); onChange?.() }
  const del = async (s) => {
    if (!confirm('Delete this payment?')) return
    await api.deleteSettlement(trip.id, s.id); load(); onChange?.()
  }

  const owes = bal?.owes || []
  const canAdd = members.filter(m => m.active).length > 1

  return (
    <div className="space-y-4">
      <button onClick={() => canAdd && setModal({})} disabled={!canAdd}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold
                   text-white bg-[#0ea5a3] hover:bg-[#0c8f8d] disabled:opacity-50 shadow-sm">
        <Plus size={18} /> Record a payment
      </button>
      {!canAdd && <p className="text-[12px] text-slate-400 text-center">Add at least two people first.</p>}

      {/* Suggested transfers from current balances */}
      <div>
        <div className="text-sm font-semibold text-slate-600 mb-2">Suggested — settle up</div>
        {bal === null ? (
          <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
        ) : owes.length === 0 ? (
          <div className="glass p-8 flex flex-col items-center text-center text-slate-400">
            <CheckCircle2 size={24} className="text-emerald-500 mb-2" />
            <p className="font-semibold text-slate-500">All settled up</p>
          </div>
        ) : (
          <div className="glass divide-y divide-[var(--border)]">
            {owes.map((o, i) => (
              <div key={i} className="flex items-center gap-2 px-4 py-3">
                <span className="font-semibold text-slate-700 text-sm">{o.from_name}</span>
                <ArrowRight size={14} className="text-slate-300" />
                <span className="font-semibold text-slate-700 text-sm flex-1">{o.to_name}</span>
                <div className="text-right mr-2">
                  <div className="font-bold text-[#15406e] tnum">{fmt(o.amount, o.currency)}</div>
                  {approxINR(o.amount, o.currency, bal.rates) && (
                    <div className="text-[11px] text-slate-400">{approxINR(o.amount, o.currency, bal.rates)}</div>
                  )}
                </div>
                <button onClick={() => setModal({
                  from_member_id: o.from_member_id, to_member_id: o.to_member_id,
                  amount: o.amount, currency: o.currency })}
                  className="text-[12px] font-semibold text-[#0ea5a3] border border-[#0ea5a3] rounded-lg px-2.5 py-1 hover:bg-[var(--teal-soft)]">
                  Settle
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recorded payments */}
      <div>
        <div className="text-sm font-semibold text-slate-600 mb-2">Recorded payments</div>
        {history === null ? (
          <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
        ) : history.length === 0 ? (
          <div className="glass p-6 text-center text-slate-400 text-sm">No payments recorded yet.</div>
        ) : (
          <div className="glass divide-y divide-[var(--border)]">
            {history.map(s => (
              <div key={s.id} className="flex items-center gap-3 px-4 py-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <HandCoins size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-700">
                    <b>{s.from_name}</b> paid <b>{s.to_name}</b>
                  </div>
                  <div className="text-[12px] text-slate-400">
                    {fmtDate(s.settled_at)}{s.note ? ` · ${s.note}` : ''}
                    {s.convert_to_currency && ` · clears ${fmt(s.amount * s.convert_rate, s.convert_to_currency)}`}
                  </div>
                </div>
                <div className="font-bold text-slate-700 tnum shrink-0">{fmt(s.amount, s.currency)}</div>
                <button onClick={() => del(s)} className="text-slate-300 hover:text-red-500 p-1 shrink-0" aria-label="Delete">
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {modal && (
        <SettlementModal trip={trip} members={members} rates={rates}
          prefill={Object.keys(modal).length ? modal : null}
          onClose={() => setModal(null)} onSaved={onSaved} />
      )}
    </div>
  )
}
