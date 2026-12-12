import { useEffect, useState } from 'react'
import { Loader2, ArrowRight, Plus, Trash2, HandCoins, CheckCircle2 } from 'lucide-react'
import { api } from '../api'
import { fmt, fmtDate, fmtSigned, approxINR } from '../format'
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
  const PERSON_COLORS = ['#f15a29', '#3b82f6', '#8b5cf6', '#ec4899', '#0ea5a3', '#f6b93b', '#ef4444']
  const personColor = (id) => PERSON_COLORS[Math.abs(id) % PERSON_COLORS.length]
  const initial = (name) => (name || '?').trim().charAt(0).toUpperCase()
  const inr = (v) => `≈ ₹${Math.round(Math.abs(v || 0)).toLocaleString('en-IN')}`
  // Pending balances first (biggest owed → owing), settled people pushed to the end.
  const ranked = bal ? [...(bal.members || [])].sort((a, b) => {
    const sa = Math.abs(a.approx_base) <= 0.5, sb = Math.abs(b.approx_base) <= 0.5
    if (sa !== sb) return sa ? 1 : -1
    return b.approx_base - a.approx_base
  }) : []

  return (
    <div className="space-y-4">
      {/* Per-person net — single row, horizontal scroll (where each person stands) */}
      {ranked.length > 0 && (
        <div data-noswipe className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          {ranked.map((m, i) => {
            const net = m.approx_base
            const entries = Object.entries(m.balances)
            return (
              <div key={m.member_id} className="glass p-3 border-l-4 min-w-[158px] shrink-0" style={{ borderLeftColor: PERSON_COLORS[i % PERSON_COLORS.length] }}>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">{m.display_name}</div>
                <div className={`text-base font-extrabold tnum mt-0.5 truncate ${net > 0.5 ? 'text-emerald-600' : net < -0.5 ? 'text-red-500' : 'text-slate-500'}`}>
                  {net > 0.5 ? `is owed ${inr(net)}` : net < -0.5 ? `owes ${inr(net)}` : 'settled'}
                </div>
                {entries.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {entries.map(([ccy, amt]) => (
                      <span key={ccy} className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md tnum ${amt > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-500'}`}>
                        {fmtSigned(amt, ccy)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Suggested transfers */}
      <div className="glass p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="font-bold text-[#15406e]">Suggested — settle up</div>
          <button onClick={() => canAdd && setModal({})} disabled={!canAdd}
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold
                       text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 shrink-0">
            <Plus size={16} /> Record a payment
          </button>
        </div>
        {bal === null ? (
          <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
        ) : owes.length === 0 ? (
          <div className="p-8 flex flex-col items-center text-center text-slate-400">
            <CheckCircle2 size={24} className="text-emerald-500 mb-2" />
            <p className="font-semibold text-slate-500">All settled up</p>
          </div>
        ) : (
          <div className="space-y-2">
            {owes.map((o, i) => (
              <div key={i} className="border border-[var(--border)] rounded-xl px-3 py-2.5 flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                  style={{ background: personColor(o.from_member_id) }}>{initial(o.from_name)}</span>
                <div className="min-w-0 flex-1 flex items-center gap-1.5 text-sm">
                  <span className="font-semibold text-slate-700 truncate">{o.from_name}</span>
                  <ArrowRight size={13} className="text-slate-300 shrink-0" />
                  <span className="font-semibold text-slate-700 truncate">{o.to_name}</span>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-[#15406e] tnum">{fmt(o.amount, o.currency)}</div>
                  {approxINR(o.amount, o.currency, bal.rates) && (
                    <div className="text-[11px] text-slate-400">{approxINR(o.amount, o.currency, bal.rates)}</div>
                  )}
                </div>
                <button onClick={() => setModal({
                  from_member_id: o.from_member_id, to_member_id: o.to_member_id,
                  amount: o.amount, currency: o.currency })}
                  className="text-[12px] font-semibold text-[#f15a29] border border-[#f15a29] rounded-lg px-2.5 py-1 hover:bg-[var(--teal-soft)] shrink-0">
                  Settle
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recorded payments */}
      <div className="glass p-4">
        <div className="font-bold text-[#15406e] mb-3">Recorded payments</div>
        {history === null ? (
          <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
        ) : history.length === 0 ? (
          <div className="p-6 text-center text-slate-400 text-sm">No payments recorded yet.</div>
        ) : (
          <div className="space-y-2">
            {history.map(s => (
              <div key={s.id} className="border border-[var(--border)] rounded-xl px-3 py-2.5 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <HandCoins size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-700"><b>{s.from_name}</b> paid <b>{s.to_name}</b></div>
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

      {/* Mobile floating record button */}
      {canAdd && (
        <button onClick={() => setModal({})}
          className="sm:hidden fixed bottom-5 right-5 z-30 w-14 h-14 rounded-full bg-[#f15a29] hover:bg-[#d94e1f]
                     text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
          aria-label="Record a payment">
          <Plus size={26} />
        </button>
      )}

      {modal && (
        <SettlementModal trip={trip} members={members} rates={rates}
          prefill={Object.keys(modal).length ? modal : null}
          onClose={() => setModal(null)} onSaved={onSaved} />
      )}
    </div>
  )
}
