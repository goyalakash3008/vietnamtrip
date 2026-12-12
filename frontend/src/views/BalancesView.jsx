import { useEffect, useState } from 'react'
import { Loader2, ArrowRight, CheckCircle2 } from 'lucide-react'
import { api } from '../api'
import { fmt, fmtSigned, approxINR } from '../format'

const PERSON_COLORS = ['#f15a29', '#3b82f6', '#8b5cf6', '#ec4899', '#0ea5a3', '#f6b93b', '#ef4444']
const personColor = (id) => PERSON_COLORS[Math.abs(id) % PERSON_COLORS.length]
const initial = (name) => (name || '?').trim().charAt(0).toUpperCase()
const inr = (v) => `≈ ₹${Math.round(Math.abs(v || 0)).toLocaleString('en-IN')}`

export default function BalancesView({ trip, refreshKey }) {
  const [data, setData] = useState(null)
  useEffect(() => { api.balances(trip.id).then(setData).catch(() => setData({ members: [], owes: [], rates: {} })) },
    [trip.id, refreshKey])

  if (!data) return <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>

  const settled = data.owes.length === 0
  const ranked = [...data.members].sort((a, b) => b.approx_base - a.approx_base)
  const anyBalances = ranked.some(m => Object.keys(m.balances).length)

  return (
    <div className="space-y-4">
      {/* Per-person net — single row, horizontal scroll (like the Expenses KPIs) */}
      <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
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

      {/* Who owes whom */}
      <div className="glass p-4">
        <div className="font-bold text-[#15406e] mb-3">Settle up — who owes whom</div>
        {settled ? (
          <div className="p-8 flex flex-col items-center text-center text-slate-400">
            <CheckCircle2 size={24} className="text-emerald-500 mb-2" />
            <p className="font-semibold text-slate-500">{anyBalances ? 'All settled up' : 'Nothing to settle yet'}</p>
            <p className="text-sm mt-1">{anyBalances ? 'No one owes anyone.' : 'Add expenses to see balances.'}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {data.owes.map((o, i) => (
              <div key={i} className="border border-[var(--border)] rounded-xl px-3 py-2.5 flex items-center gap-3">
                <span className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                  style={{ background: personColor(o.from_member_id) }}>{initial(o.from_name)}</span>
                <div className="min-w-0 flex-1 flex items-center gap-1.5 text-sm">
                  <span className="font-semibold text-slate-700 truncate">{o.from_name}</span>
                  <ArrowRight size={13} className="text-slate-300 shrink-0" />
                  <span className="font-semibold text-slate-700 truncate">{o.to_name}</span>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-[#15406e] tnum">{fmt(o.amount, o.currency)}</div>
                  {approxINR(o.amount, o.currency, data.rates) && (
                    <div className="text-[11px] text-slate-400">{approxINR(o.amount, o.currency, data.rates)}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-slate-400 mt-3">
          Balances are tracked per currency. ≈ ₹ is a live estimate for scale only — settle in the original currencies.
        </p>
      </div>
    </div>
  )
}
