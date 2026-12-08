import { useState } from 'react'
import { RefreshCw, TrendingUp } from 'lucide-react'

// Friendly rate lines relative to INR. inr_per_unit: {USD: 84, VND: 0.00357, ...}
function lines(rates) {
  const out = []
  if (rates?.USD) out.push(`$1 = ₹${rates.USD.toFixed(2)}`)
  if (rates?.VND) out.push(`₫1,000 = ₹${(rates.VND * 1000).toFixed(2)}`)
  return out
}

export default function RatesStrip({ rates, date, onRefresh }) {
  const [spinning, setSpinning] = useState(false)
  const ls = lines(rates)
  if (!ls.length) return null

  const refresh = async () => {
    if (spinning) return
    setSpinning(true)
    try { await onRefresh?.() } finally { setSpinning(false) }
  }

  return (
    <div className="flex items-center gap-2 mt-2 px-3 py-2 rounded-xl bg-white/60 border border-[var(--border)] text-[12px] text-slate-500">
      <TrendingUp size={14} className="text-[#0ea5a3] shrink-0" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 flex-1 min-w-0 tnum">
        {ls.map((l, i) => <span key={i}>{l}</span>)}
      </div>
      <span className="hidden sm:inline text-slate-300">·</span>
      <span className="hidden sm:inline text-slate-400">indicative</span>
      <button onClick={refresh} className="text-slate-400 hover:text-[#0ea5a3] p-0.5 shrink-0" aria-label="Refresh rates">
        <RefreshCw size={13} className={spinning ? 'animate-spin' : ''} />
      </button>
    </div>
  )
}
