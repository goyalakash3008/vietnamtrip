import { useEffect, useState } from 'react'
import { UserPlus, Trash2, Mail, Loader2, User, KeyRound, Eye, EyeOff } from 'lucide-react'
import { api } from '../api'

export default function PeopleView({ trip }) {
  const [members, setMembers] = useState(null)
  const [mode, setMode] = useState('email')   // 'email' | 'login'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [showPw, setShowPw] = useState(false)

  const load = () => api.trip(trip.id).then(t => setMembers(t.members)).catch(() => setMembers([]))
  useEffect(() => { load() }, [trip.id])

  const add = async () => {
    if (!name.trim() || busy) return
    setBusy(true); setErr('')
    const body = mode === 'login'
      ? { display_name: name.trim(), username: username.trim(), password }
      : { display_name: name.trim(), email: email.trim() || undefined }
    try {
      await api.addMember(trip.id, body)
      setName(''); setEmail(''); setUsername(''); setPassword(''); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const remove = async (m) => {
    if (!confirm(`Remove ${m.display_name} from the trip?`)) return
    setErr('')
    try { await api.deleteMember(trip.id, m.id); await load() }
    catch (e) { setErr(e.message) }
  }

  const inputCls = "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40"
  const canAdd = name.trim() && (mode === 'email' || (username.trim() && password))

  return (
    <div className="space-y-4">
      <div className="glass p-4">
        <div className="text-sm font-semibold text-slate-600 mb-3 flex items-center gap-2">
          <UserPlus size={16} className="text-[#f15a29]" /> Add someone
        </div>

        {/* mode toggle */}
        <div className="flex rounded-lg bg-slate-100 p-0.5 mb-3 w-fit">
          {[['email', 'Email'], ['login', 'Username + password']].map(([k, l]) => (
            <button key={k} onClick={() => { setMode(k); setErr('') }}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold whitespace-nowrap transition-all
                ${mode === k ? 'bg-white shadow-sm text-[#f15a29]' : 'text-slate-500 hover:text-slate-700'}`}>
              {l}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Name" className={inputCls} />
          {mode === 'email' ? (
            <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email (optional, for Google sign-in)" className={inputCls} />
          ) : (
            <div className="flex flex-col sm:flex-row gap-2">
              <input value={username} onChange={e => setUsername(e.target.value)} placeholder="Username" autoComplete="off" className={inputCls + ' flex-1'} />
              <div className="relative flex-1">
                <input value={password} onChange={e => setPassword(e.target.value)} type={showPw ? 'text' : 'password'} placeholder="Password" autoComplete="new-password" className={inputCls + ' pr-10'} />
                <button type="button" onClick={() => setShowPw(s => !s)} tabIndex={-1}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}
          <button onClick={add} disabled={busy || !canAdd}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center justify-center gap-2">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Add
          </button>
        </div>

        {err && <div className="text-sm text-red-600 mt-2">{err}</div>}
        <p className="text-[12px] text-slate-400 mt-2">
          {mode === 'email'
            ? 'With an email, they sign in with Google. Without one, they still count in splits.'
            : 'They sign in with this username and password — no Google needed.'}
        </p>
      </div>

      <div className="glass divide-y divide-[var(--border)]">
        {members === null && <div className="p-6 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>}
        {members?.map(m => {
          const isLogin = (m.email || '').endsWith('@vn.local')
          return (
            <div key={m.id} className="flex items-center gap-3 px-4 py-3">
              <div className="w-9 h-9 rounded-full bg-[#15406e] text-white flex items-center justify-center text-sm font-bold">
                {(m.display_name || '?').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-700 text-sm flex items-center gap-2">
                  {m.display_name}
                  {m.role === 'owner' && <span className="text-[10px] font-bold text-[#f15a29] bg-[var(--teal-soft)] px-1.5 py-0.5 rounded">OWNER</span>}
                </div>
                {m.email && (
                  <div className="text-[12px] text-slate-400 flex items-center gap-1">
                    {isLogin
                      ? <><KeyRound size={11} /> {m.email.replace('@vn.local', '')} · password</>
                      : <><Mail size={11} /> {m.email}</>}
                  </div>
                )}
              </div>
              {m.role !== 'owner' && (
                <button onClick={() => remove(m)} className="text-slate-300 hover:text-red-500 p-1.5" aria-label="Remove">
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          )
        })}
        {members?.length === 0 && <div className="p-6 text-center text-slate-400 text-sm">No one yet — add your crew above.</div>}
      </div>
    </div>
  )
}
