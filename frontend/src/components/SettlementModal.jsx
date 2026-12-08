import { useState } from 'react'
import { Loader2, ArrowRight } from 'lucide-react'
import Modal from './Modal'
import { api } from '../api'
import { CCY_LIST, fmt } from '../format'

// Default convert rate (units of `to` per 1 `from`) from the live ≈INR rates.
function defaultRate(fromCcy, toCcy, rates) {
  const a = rates?.[fromCcy], b = rates?.[toCcy]
  if (!a || !b) return ''
  return +(a / b).toFixed(toCcy === 'VND' ? 2 : 4)
}

export default function SettlementModal({ trip, members, rates, prefill, onClose, onSaved }) {
  const active = members.filter(m => m.active)
  const [from, setFrom] = useState(prefill?.from_member_id || active[0]?.id)
  const [to, setTo] = useState(prefill?.to_member_id || active[1]?.id || active[0]?.id)
  const [amount, setAmount] = useState(prefill?.amount ?? '')
  const [ccy, setCcy] = useState(prefill?.currency || trip.base_currency || 'INR')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')
  const [convert, setConvert] = useState(false)
  const [convCcy, setConvCcy] = useState(prefill?.currency && prefill.currency !== 'INR' ? prefill.currency : 'VND')
  const [rate, setRate] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const nameOf = (id) => members.find(m => m.id === id)?.display_name || '?'
  const amt = Number(amount) || 0
  const cleared = convert && rate ? amt * Number(rate) : 0

  const toggleConvert = () => {
    const next = !convert
    setConvert(next)
    if (next && !rate) setRate(defaultRate(ccy, convCcy, rates))
  }
  const onConvCcy = (c) => { setConvCcy(c); setRate(defaultRate(ccy, c, rates)) }

  const save = async () => {
    setErr('')
    if (!amt) return setErr('Enter an amount')
    if (from === to) return setErr('Payer and payee must be different')
    if (convert && (!rate || Number(rate) <= 0)) return setErr('Enter the conversion rate')
    setBusy(true)
    try {
      await api.addSettlement(trip.id, {
        from_member_id: from, to_member_id: to, amount: amt, currency: ccy,
        settled_at: date, note: note.trim() || undefined,
        convert_to_currency: convert ? convCcy : undefined,
        convert_rate: convert ? Number(rate) : undefined,
      })
      onSaved?.()
    } catch (e) { setErr(e.message); setBusy(false) }
  }

  const inputCls = "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40"

  return (
    <Modal title="Record a payment" onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
          <button onClick={save} disabled={busy}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center gap-2">
            {busy && <Loader2 size={15} className="animate-spin" />} Record
          </button>
        </div>
      }>
      {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{err}</div>}

      <div className="flex items-end gap-2 mb-3">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Who paid</label>
          <select value={from} onChange={e => setFrom(Number(e.target.value))} className={inputCls}>
            {active.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        </div>
        <ArrowRight size={18} className="text-slate-300 mb-2.5 shrink-0" />
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Paid to</label>
          <select value={to} onChange={e => setTo(Number(e.target.value))} className={inputCls}>
            {active.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        </div>
      </div>

      <div className="flex gap-2 mb-3">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Amount</label>
          <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Currency</label>
          <div className="flex gap-1">
            {CCY_LIST.map(c => (
              <button key={c} onClick={() => { setCcy(c); if (convert) setRate(defaultRate(c, convCcy, rates)) }}
                className={`px-3 py-2.5 rounded-xl text-sm font-semibold border ${ccy === c
                  ? 'border-[#f15a29] bg-[var(--teal-soft)] text-[#f15a29]' : 'border-slate-200 text-slate-500'}`}>{c}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-2 mb-3">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Date</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className={inputCls} />
        </div>
        <div className="flex-[2]">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Note (optional)</label>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. UPI" className={inputCls} />
        </div>
      </div>

      <label className="flex items-center gap-2 mb-2 cursor-pointer">
        <input type="checkbox" checked={convert} onChange={toggleConvert} className="accent-[#f15a29] w-4 h-4" />
        <span className="text-sm font-semibold text-slate-600">Convert &amp; settle (clear a debt in another currency)</span>
      </label>

      {convert && (
        <div className="glass p-3 bg-slate-50">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">Clears a debt in</span>
            <select value={convCcy} onChange={e => onConvCcy(e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-slate-200 text-sm font-semibold">
              {CCY_LIST.filter(c => c !== ccy).map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <span className="text-slate-500">at</span>
            <input type="number" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)}
              className="w-24 px-2 py-1.5 rounded-lg border border-slate-200 text-sm text-right" />
            <span className="text-slate-400 text-[12px]">{convCcy}/{ccy}</span>
          </div>
          <div className="text-[13px] text-slate-600 mt-2">
            {nameOf(from)} pays {nameOf(to)} <b>{fmt(amt, ccy)}</b> → clears <b>{fmt(cleared, convCcy)}</b>
          </div>
        </div>
      )}
    </Modal>
  )
}
