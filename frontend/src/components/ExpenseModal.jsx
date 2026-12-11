import { useMemo, useState } from 'react'
import { Loader2, User } from 'lucide-react'
import Modal from './Modal'
import Attachments from './Attachments'
import { api } from '../api'
import { CCY_LIST, fmt, sym } from '../format'

const DEC = { INR: 2, USD: 2, VND: 0 }
const CATEGORIES = ['Food', 'Stay', 'Flights', 'Visa', 'Transport', 'Activities', 'Shopping', 'Other']
const METHODS = [
  { key: 'equal',  label: 'Equally' },
  { key: 'pct',    label: 'By %' },
  { key: 'shares', label: 'By shares' },
  { key: 'exact',  label: 'Exact' },
]

// Mirror backend money.py largest-remainder allocation so the preview matches the save.
function allocate(totalMinor, weights) {
  const tot = weights.reduce((a, b) => a + b, 0)
  if (tot <= 0) return weights.map(() => 0)
  const raw = weights.map(w => (totalMinor * w) / tot)
  const floors = raw.map(x => Math.floor(x))
  let rem = totalMinor - floors.reduce((a, b) => a + b, 0)
  const order = raw.map((x, i) => [i, x - floors[i]]).sort((a, b) => b[1] - a[1])
  for (let k = 0; k < rem; k++) floors[order[k % order.length][0]]++
  return floors
}

function computeSplits(amount, ccy, method, ids, vals) {
  const d = DEC[ccy] ?? 2, f = 10 ** d
  const totalMinor = Math.round((Number(amount) || 0) * f)
  const out = {}
  if (ids.length === 0) return out
  let alloc
  if (method === 'equal') alloc = allocate(totalMinor, ids.map(() => 1))
  else if (method === 'exact') alloc = ids.map(id => Math.round((Number(vals[id]) || 0) * f))
  else alloc = allocate(totalMinor, ids.map(id => Math.max(0, Number(vals[id]) || 0)))
  ids.forEach((id, i) => { out[id] = alloc[i] / f })
  return out
}

export default function ExpenseModal({ trip, members, expense, onClose, onSaved }) {
  const editing = !!expense
  const active = members.filter(m => m.active)
  // Who can be split with / set as Paid-by: members with Expense Share on, plus anyone
  // already on THIS expense (so editing an old one never silently drops a member).
  const inExpense = new Set(
    expense ? [...expense.splits.map(s => s.member_id), expense.paid_by_member_id] : [])
  const splitable = active.filter(m => m.in_splits !== 0 || inExpense.has(m.id))
  const firstId = splitable[0]?.id

  const [desc, setDesc] = useState(expense?.description || '')
  const [amount, setAmount] = useState(expense?.orig_amount ?? '')
  const [ccy, setCcy] = useState(expense?.orig_currency || trip.base_currency || 'INR')
  const [date, setDate] = useState(expense?.spent_at || new Date().toISOString().slice(0, 10))
  const [category, setCategory] = useState(expense?.category || 'Food')
  const [paidBy, setPaidBy] = useState(expense?.paid_by_member_id || firstId)
  const [method, setMethod] = useState(expense?.split_method || 'equal')
  const [ids, setIds] = useState(
    expense ? expense.splits.map(s => s.member_id) : splitable.map(m => m.id))
  const [vals, setVals] = useState(() => {
    const v = {}; (expense?.splits || []).forEach(s => { v[s.member_id] = s.share_value }); return v
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [queuedFiles, setQueuedFiles] = useState([])

  const nameOf = (id) => members.find(m => m.id === id)?.display_name || '?'
  const toggle = (id) => setIds(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id])

  const preview = useMemo(
    () => computeSplits(amount, ccy, method, ids, vals),
    [amount, ccy, method, ids, vals])

  const previewSum = Object.values(preview).reduce((a, b) => a + b, 0)
  const pctSum = method === 'pct' ? ids.reduce((a, id) => a + (Number(vals[id]) || 0), 0) : null
  const amt = Number(amount) || 0
  const mismatch =
    (method === 'exact' && Math.abs(previewSum - amt) > 0.009) ||
    (method === 'pct' && Math.abs((pctSum ?? 0) - 100) > 0.01)

  const save = async () => {
    setErr('')
    if (!amt) return setErr('Enter an amount')
    if (ids.length === 0) return setErr('Pick who to split with')
    setBusy(true)
    const payload = {
      description: desc.trim(), category, orig_amount: amt, orig_currency: ccy,
      paid_by_member_id: paidBy, spent_at: date, split_method: method,
      splits: ids.map(id => ({ member_id: id, share_value: method === 'equal' ? undefined : (Number(vals[id]) || 0) })),
    }
    try {
      const res = editing
        ? await api.updateExpense(trip.id, expense.id, payload)
        : await api.addExpense(trip.id, payload)
      // New expense: upload any files queued in the Attachments picker now that we have an id.
      if (!editing && queuedFiles.length && res?.id) {
        const fd = new FormData(); queuedFiles.forEach(f => fd.append('files', f))
        try { await api.uploadAttachments(trip.id, res.id, fd) } catch { /* expense saved; ignore upload hiccup */ }
      }
      onSaved?.()
    } catch (e) { setErr(e.message); setBusy(false) }
  }

  const inputCls = "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40"

  return (
    <Modal title={editing ? 'Edit expense' : 'Add expense'} onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
          <button onClick={save} disabled={busy || mismatch}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center gap-2">
            {busy && <Loader2 size={15} className="animate-spin" />} {editing ? 'Save' : 'Add expense'}
          </button>
        </div>
      }>
      {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{err}</div>}

      {editing && expense.created_by_name && (
        <div className="flex items-center gap-1.5 text-[12px] text-slate-400 mb-3">
          <User size={13} /> Added by {expense.created_by_name}
        </div>
      )}

      <label className="block text-xs font-semibold text-slate-500 mb-1">Description</label>
      <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Dinner at Pho 24" className={inputCls + ' mb-3'} />

      <div className="flex gap-2 mb-3">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Amount</label>
          <input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Currency</label>
          <div className="flex gap-1">
            {CCY_LIST.map(c => (
              <button key={c} onClick={() => setCcy(c)}
                className={`px-3 py-2.5 rounded-xl text-sm font-semibold border ${ccy === c
                  ? 'border-[#f15a29] bg-[var(--teal-soft)] text-[#f15a29]' : 'border-slate-200 text-slate-500'}`}>{c}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex gap-2 mb-3">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Paid by</label>
          <select value={paidBy} onChange={e => setPaidBy(Number(e.target.value))} className={inputCls}>
            {splitable.map(m => <option key={m.id} value={m.id}>{m.display_name}</option>)}
          </select>
        </div>
        <div className="flex-1">
          <label className="block text-xs font-semibold text-slate-500 mb-1">Date</label>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} className={inputCls} />
        </div>
      </div>

      <label className="block text-xs font-semibold text-slate-500 mb-1">Category</label>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {CATEGORIES.map(c => (
          <button key={c} onClick={() => setCategory(c)}
            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold border ${category === c
              ? 'border-[#15406e] bg-[var(--navy-light)] text-[#15406e]' : 'border-slate-200 text-slate-500'}`}>{c}</button>
        ))}
      </div>

      <div className="flex items-center justify-between mb-2">
        <label className="text-xs font-semibold text-slate-500">Split</label>
        <div className="flex gap-1">
          {METHODS.map(m => (
            <button key={m.key} onClick={() => setMethod(m.key)}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold ${method === m.key
                ? 'bg-[#f15a29] text-white' : 'text-slate-500 hover:bg-slate-100'}`}>{m.label}</button>
          ))}
        </div>
      </div>

      <div className="glass divide-y divide-[var(--border)] mb-2">
        {splitable.map(m => {
          const on = ids.includes(m.id)
          return (
            <div key={m.id} className={`flex items-center gap-3 px-3 py-2 ${on ? '' : 'opacity-50'}`}>
              <input type="checkbox" checked={on} onChange={() => toggle(m.id)} className="accent-[#f15a29] w-4 h-4" />
              <div className="flex-1 text-sm text-slate-700">{m.display_name}</div>
              {on && method !== 'equal' && (
                <input type="number" inputMode="decimal" value={vals[m.id] ?? ''} placeholder={method === 'pct' ? '%' : method === 'shares' ? 'shares' : '0'}
                  onChange={e => setVals(v => ({ ...v, [m.id]: e.target.value }))}
                  className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-sm text-right" />
              )}
              {on && <div className="w-24 text-right text-sm font-semibold text-slate-600 tnum">{fmt(preview[m.id] || 0, ccy)}</div>}
            </div>
          )
        })}
      </div>

      <div className={`text-[12px] flex justify-between ${mismatch ? 'text-red-600' : 'text-slate-400'}`}>
        <span>
          {method === 'pct' ? `Percentages total ${(pctSum ?? 0).toFixed(0)}% (must be 100%)`
            : method === 'exact' ? `Split total must equal the amount`
            : `${ids.length} ${ids.length === 1 ? 'person' : 'people'}`}
        </span>
        <span className="tnum">{fmt(previewSum, ccy)} of {fmt(amt, ccy)}</span>
      </div>

      <div className="mt-4 pt-4 border-t border-[var(--border)]">
        <Attachments trip={trip} expenseId={editing ? expense.id : null} onFilesQueued={setQueuedFiles} />
      </div>
    </Modal>
  )
}
