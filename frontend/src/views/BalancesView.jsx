import { useEffect, useState } from 'react'
import { Loader2, ArrowRight, Scale } from 'lucide-react'
import { api } from '../api'
import { fmt, fmtSigned, approxINR } from '../format'

export default function BalancesView({ trip, refreshKey }) {
  const [data, setData] = useState(null)
  useEffect(() => { api.balances(trip.id).then(setData).catch(() => setData({ members: [], owes: [], rates: {} })) },
    [trip.id, refreshKey])

  if (!data) return <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>

  const settled = data.owes.length === 0
  const anyBalances = data.members.some(m => Object.keys(m.balances).length)

  return (
    <div className="space-y-4">
      {/* Who owes whom */}
      <div>
        <div className="text-sm font-semibold text-slate-600 mb-2">Who owes whom</div>
        {settled ? (
          <div className="glass p-8 flex flex-col items-center text-center text-slate-400">
            <Scale size={24} className="text-[#0ea5a3] mb-2" />
            <p className="font-semibold text-slate-500">{anyBalances ? 'All settled up' : 'Nothing to settle yet'}</p>
            <p className="text-sm mt-1">{anyBalances ? 'No one owes anyone.' : 'Add expenses to see balances.'}</p>
          </div>
        ) : (
          <div className="glass divide-y divide-[var(--border)]">
            {data.owes.map((o, i) => (
              <div key={i} className="flex items-center gap-2 px-4 py-3">
                <span className="font-semibold text-slate-700 text-sm">{o.from_name}</span>
                <ArrowRight size={15} className="text-slate-300" />
                <span className="font-semibold text-slate-700 text-sm flex-1">{o.to_name}</span>
                <div className="text-right">
                  <div className="font-bold text-[#15406e] tnum">{fmt(o.amount, o.currency)}</div>
                  {approxINR(o.amount, o.currency, data.rates) && (
                    <div className="text-[11px] text-slate-400">{approxINR(o.amount, o.currency, data.rates)}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Per-person balances */}
      <div>
        <div className="text-sm font-semibold text-slate-600 mb-2">Balances by person</div>
        <div className="glass divide-y divide-[var(--border)]">
          {data.members.map(m => {
            const entries = Object.entries(m.balances)
            return (
              <div key={m.member_id} className="px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700 text-sm">{m.display_name}</span>
                  {entries.length === 0
                    ? <span className="text-[12px] text-slate-400">settled</span>
                    : <span className={`text-[12px] font-semibold ${m.approx_base > 0 ? 'text-emerald-600' : m.approx_base < 0 ? 'text-red-500' : 'text-slate-400'}`}>
                        {m.approx_base > 0 ? 'is owed ' : m.approx_base < 0 ? 'owes ' : ''}≈ ₹{Math.abs(m.approx_base).toLocaleString('en-IN')}
                      </span>}
                </div>
                {entries.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {entries.map(([ccy, amt]) => (
                      <span key={ccy}
                        className={`text-[12px] font-semibold px-2 py-1 rounded-lg tnum ${amt > 0
                          ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-500'}`}>
                        {fmtSigned(amt, ccy)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <p className="text-[11px] text-slate-400 mt-2">
          Balances are tracked per currency. ≈ ₹ is a live estimate for scale only — settle in the original currencies.
        </p>
      </div>
    </div>
  )
}
