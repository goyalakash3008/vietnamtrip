import { useEffect, useState } from 'react'
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts'
import { api } from '../api'
import { fmt } from '../format'

const CAT_COLOR = {
  Food: '#f6b93b', Stay: '#15406e', Transport: '#f15a29',
  Activities: '#8b5cf6', Shopping: '#ec4899', Other: '#64748b', General: '#94a3b8',
}
const colorFor = (c) => CAT_COLOR[c] || '#94a3b8'

export default function TripSummary({ trip, refreshKey }) {
  const [s, setS] = useState(null)
  useEffect(() => { api.summary(trip.id).then(setS).catch(() => setS(null)) }, [trip.id, refreshKey])

  if (!s || s.expense_count === 0) return null

  const pie = s.by_category.filter(c => c.approx_base > 0)
    .map(c => ({ name: c.category, value: c.approx_base }))

  return (
    <div className="glass p-4 mb-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[12px] text-slate-400 font-semibold uppercase tracking-wide">Total spent</div>
          <div className="text-2xl font-extrabold text-[#15406e] tnum">
            ≈ ₹{Math.round(s.approx_base_total).toLocaleString('en-IN')}
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {s.totals.map(t => (
              <span key={t.currency} className="text-[12px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg tnum">
                {fmt(t.total, t.currency)}
              </span>
            ))}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">{s.expense_count} expenses · ≈ ₹ indicative</div>
        </div>
        {pie.length > 0 && (
          <div className="w-24 h-24 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pie} dataKey="value" innerRadius={26} outerRadius={46} paddingAngle={2} stroke="none">
                  {pie.map((e, i) => <Cell key={i} fill={colorFor(e.name)} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 pt-3 border-t border-[var(--border)]">
        {s.by_category.map(c => (
          <div key={c.category} className="flex items-center gap-1.5 text-[12px]">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: colorFor(c.category) }} />
            <span className="text-slate-500">{c.category}</span>
            <span className="font-semibold text-slate-700 tnum">≈ ₹{Math.round(c.approx_base).toLocaleString('en-IN')}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
