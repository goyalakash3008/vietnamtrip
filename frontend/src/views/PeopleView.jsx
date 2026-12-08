import { useEffect, useState } from 'react'
import { UserPlus, Trash2, Mail, Loader2 } from 'lucide-react'
import { api } from '../api'

export default function PeopleView({ trip }) {
  const [members, setMembers] = useState(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = () => api.trip(trip.id).then(t => setMembers(t.members)).catch(() => setMembers([]))
  useEffect(() => { load() }, [trip.id])

  const add = async () => {
    if (!name.trim() || busy) return
    setBusy(true); setErr('')
    try {
      await api.addMember(trip.id, { display_name: name.trim(), email: email.trim() || undefined })
      setName(''); setEmail(''); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const remove = async (m) => {
    if (!confirm(`Remove ${m.display_name} from the trip?`)) return
    setErr('')
    try { await api.deleteMember(trip.id, m.id); await load() }
    catch (e) { setErr(e.message) }
  }

  return (
    <div className="space-y-4">
      <div className="glass p-4">
        <div className="text-sm font-semibold text-slate-600 mb-3 flex items-center gap-2">
          <UserPlus size={16} className="text-[#f15a29]" /> Invite someone
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Name"
            className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
          <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email (optional, for Google sign-in)"
            className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40" />
          <button onClick={add} disabled={busy || !name.trim()}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center justify-center gap-2">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Add
          </button>
        </div>
        {err && <div className="text-sm text-red-600 mt-2">{err}</div>}
        <p className="text-[12px] text-slate-400 mt-2">
          With an email, they can sign in with Google and see the trip. Without one, they still count in splits.
        </p>
      </div>

      <div className="glass divide-y divide-[var(--border)]">
        {members === null && <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>}
        {members?.map(m => (
          <div key={m.id} className="flex items-center gap-3 px-4 py-3">
            <div className="w-9 h-9 rounded-full bg-[#15406e] text-white flex items-center justify-center text-sm font-bold">
              {(m.display_name || '?').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-700 text-sm flex items-center gap-2">
                {m.display_name}
                {m.role === 'owner' && <span className="text-[10px] font-bold text-[#f15a29] bg-[var(--teal-soft)] px-1.5 py-0.5 rounded">OWNER</span>}
              </div>
              {m.email && <div className="text-[12px] text-slate-400 flex items-center gap-1"><Mail size={11} /> {m.email}</div>}
            </div>
            {m.role !== 'owner' && (
              <button onClick={() => remove(m)} className="text-slate-300 hover:text-red-500 p-1.5" aria-label="Remove">
                <Trash2 size={16} />
              </button>
            )}
          </div>
        ))}
        {members?.length === 0 && <div className="p-6 text-center text-slate-400 text-sm">No one yet — add your crew above.</div>}
      </div>
    </div>
  )
}
