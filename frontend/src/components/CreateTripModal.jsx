import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import Modal from './Modal'
import { api } from '../api'
import { CCY_LIST } from '../format'

export default function CreateTripModal({ onClose, onCreated }) {
  const [name, setName] = useState('')
  const [base, setBase] = useState('INR')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const submit = async () => {
    if (!name.trim() || busy) return
    setBusy(true); setErr('')
    try {
      const t = await api.createTrip({ name: name.trim(), base_currency: base })
      onCreated?.(t)
    } catch (e) { setErr(e.message); setBusy(false) }
  }

  return (
    <Modal title="New trip" onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
          <button onClick={submit} disabled={busy || !name.trim()}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center gap-2">
            {busy && <Loader2 size={15} className="animate-spin" />} Create
          </button>
        </div>
      }>
      {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{err}</div>}
      <label className="block text-xs font-semibold text-slate-500 mb-1">Trip name</label>
      <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Vietnam 2026"
        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
      <label className="block text-xs font-semibold text-slate-500 mb-1">Home currency (for the ≈ hint)</label>
      <div className="flex gap-2">
        {CCY_LIST.map(c => (
          <button key={c} onClick={() => setBase(c)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold border ${base === c
              ? 'border-[#f15a29] bg-[var(--teal-soft)] text-[#f15a29]' : 'border-slate-200 text-slate-500'}`}>
            {c}
          </button>
        ))}
      </div>
    </Modal>
  )
}
