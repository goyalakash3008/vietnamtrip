import { useEffect, useState } from 'react'
import { UserPlus, Trash2, Mail, Loader2, User, KeyRound, Eye, EyeOff, Pencil } from 'lucide-react'
import Modal from '../components/Modal'
import { api } from '../api'

const isPwUser = (m) => (m.email || '').endsWith('@vn.local')
const inputCls = "w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400/40"

export default function PeopleView({ trip, user }) {
  const [members, setMembers] = useState(null)
  const isOwner = user?.role === 'owner'
    || (members || []).some(m => m.role === 'owner' && m.user_id === user?.id)
  const [mode, setMode] = useState('email')   // 'email' | 'login'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [roleOwner, setRoleOwner] = useState(false)
  const [inSplits, setInSplits] = useState(true)
  const [isTraveller, setIsTraveller] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null)

  const load = () => api.trip(trip.id).then(t => setMembers(t.members)).catch(() => setMembers([]))
  useEffect(() => { load() }, [trip.id])

  const add = async () => {
    if (!name.trim() || busy) return
    setBusy(true); setErr('')
    const creds = mode === 'login'
      ? { username: username.trim(), password }
      : { email: email.trim() || undefined }
    const body = {
      display_name: name.trim(), ...creds,
      role: roleOwner ? 'owner' : 'member', in_splits: inSplits, is_traveller: isTraveller,
    }
    try {
      await api.addMember(trip.id, body)
      setName(''); setEmail(''); setUsername(''); setPassword('')
      setRoleOwner(false); setInSplits(true); setIsTraveller(true); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const remove = async (m) => {
    if (!confirm(`Remove ${m.display_name} from the trip?`)) return
    setErr('')
    try { await api.deleteMember(trip.id, m.id); await load() }
    catch (e) { setErr(e.message) }
  }

  const canAdd = name.trim() && (mode === 'email' || (username.trim() && password))

  return (
    <div className="space-y-4">
      {isOwner ? (
        <div className="glass p-4">
          <div className="text-sm font-semibold text-slate-600 mb-3 flex items-center gap-2">
            <UserPlus size={16} className="text-[#f15a29]" /> Add someone
          </div>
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
            <div className="border-t border-slate-100 pt-1 mt-1">
              <Toggle label="Owner" hint="Can manage people & access" checked={roleOwner} onChange={setRoleOwner} />
              <Toggle label="Expense Share" hint="Counts in expense splits" checked={inSplits} onChange={setInSplits} />
              <Toggle label="Traveller" hint="Can hold documents (visa, tickets)" checked={isTraveller} onChange={setIsTraveller} />
            </div>
            <button onClick={add} disabled={busy || !canAdd}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center justify-center gap-2">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Add
            </button>
          </div>
          {err && <div className="text-sm text-red-600 mt-2">{err}</div>}
          <p className="text-[12px] text-slate-400 mt-2">
            {mode === 'email'
              ? 'With an email they sign in with Google; leave it blank for someone who never logs in (e.g. a child). Use the toggles to control splits and documents.'
              : 'They sign in with this username and password — no Google needed.'}
          </p>
        </div>
      ) : (
        <div className="glass p-3.5 text-[12px] text-slate-400">Only the trip owner can add, edit or remove people.</div>
      )}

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
                {m.in_splits === 0 && <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">NO SPLIT</span>}
                {m.is_traveller === 0 && <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">NO DOCS</span>}
              </div>
              {isOwner && m.email && (
                <div className="text-[12px] text-slate-400 flex items-center gap-1">
                  {isPwUser(m)
                    ? <><KeyRound size={11} /> {m.email.replace('@vn.local', '')} · password</>
                    : <><Mail size={11} /> {m.email}</>}
                </div>
              )}
            </div>
            {isOwner && (
              <button onClick={() => setEditing(m)} className="text-slate-300 hover:text-[#15406e] p-1.5" aria-label="Edit">
                <Pencil size={15} />
              </button>
            )}
            {isOwner && m.role !== 'owner' && (
              <button onClick={() => remove(m)} className="text-slate-300 hover:text-red-500 p-1.5" aria-label="Remove">
                <Trash2 size={16} />
              </button>
            )}
          </div>
        ))}
        {members?.length === 0 && <div className="p-6 text-center text-slate-400 text-sm">No one yet{isOwner ? ' — add your crew above.' : '.'}</div>}
      </div>

      {editing && (
        <EditMemberModal trip={trip} member={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load() }} />
      )}
    </div>
  )
}

function EditMemberModal({ trip, member, onClose, onSaved }) {
  const pw = isPwUser(member)
  const [name, setName] = useState(member.display_name || '')
  const [email, setEmail] = useState(pw ? '' : (member.email || ''))
  const [username, setUsername] = useState(pw ? (member.email || '').replace('@vn.local', '') : '')
  const [password, setPassword] = useState('')
  const [roleOwner, setRoleOwner] = useState(member.role === 'owner')
  const [inSplits, setInSplits] = useState(member.in_splits !== 0)
  const [isTraveller, setIsTraveller] = useState(member.is_traveller !== 0)
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  // Current-password reveal (owner-only; decrypted at rest on the server).
  const [curPw, setCurPw] = useState(null)   // null = not fetched yet
  const [curShown, setCurShown] = useState(false)
  const [curBusy, setCurBusy] = useState(false)
  const [curNote, setCurNote] = useState('')

  const revealCur = async () => {
    if (curShown) return setCurShown(false)
    if (curPw != null) return setCurShown(true)
    setCurBusy(true); setCurNote('')
    try {
      const r = await api.memberPassword(trip.id, member.id)
      if (r.stored && r.password != null) { setCurPw(r.password); setCurShown(true) }
      else setCurNote('Not stored yet — set a new password below to make it viewable.')
    } catch (e) { setCurNote(e.message) } finally { setCurBusy(false) }
  }

  const save = async () => {
    if (!name.trim()) return setErr('Name is required')
    setBusy(true); setErr('')
    const body = pw
      ? { display_name: name.trim(), username: username.trim(), password: password || undefined }
      : { display_name: name.trim(), email: email.trim() || undefined }
    body.role = roleOwner ? 'owner' : 'member'
    body.in_splits = inSplits
    body.is_traveller = isTraveller
    try { await api.updateMember(trip.id, member.id, body); onSaved?.() }
    catch (e) { setErr(e.message); setBusy(false) }
  }

  return (
    <Modal title="Edit member" onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-500 hover:bg-slate-100">Cancel</button>
          <button onClick={save} disabled={busy || !name.trim()}
            className="px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f] disabled:opacity-50 flex items-center gap-2">
            {busy && <Loader2 size={15} className="animate-spin" />} Save
          </button>
        </div>
      }>
      {err && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{err}</div>}
      <label className="block text-xs font-semibold text-slate-500 mb-1">Name</label>
      <input value={name} onChange={e => setName(e.target.value)} className={inputCls + ' mb-3'} />
      {pw ? (
        <>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Username</label>
          <input value={username} onChange={e => setUsername(e.target.value)} className={inputCls + ' mb-3'} />

          <label className="block text-xs font-semibold text-slate-500 mb-1">Current password</label>
          <div className="relative mb-1">
            <input readOnly
              value={curShown && curPw != null ? curPw : (curPw != null ? '••••••••••' : '')}
              placeholder={curNote ? '' : 'Tap the eye to reveal'}
              className={inputCls + ' pr-10 bg-slate-50 font-mono'} />
            <button type="button" onClick={revealCur} tabIndex={-1}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label={curShown ? 'Hide password' : 'Show password'}>
              {curBusy ? <Loader2 size={16} className="animate-spin" /> : curShown ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {curNote && <p className="text-[11px] text-amber-600 mb-2">{curNote}</p>}
          <div className="mb-3" />

          <label className="block text-xs font-semibold text-slate-500 mb-1">New password <span className="text-slate-400 font-normal">(leave blank to keep)</span></label>
          <div className="relative">
            <input value={password} onChange={e => setPassword(e.target.value)} type={showPw ? 'text' : 'password'} autoComplete="new-password" className={inputCls + ' pr-10'} />
            <button type="button" onClick={() => setShowPw(s => !s)} tabIndex={-1}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label={showPw ? 'Hide password' : 'Show password'}>
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Email</label>
          <input value={email} onChange={e => setEmail(e.target.value)} placeholder="Email (for Google sign-in)" className={inputCls} />
        </>
      )}
      <div className="border-t border-slate-100 mt-4 pt-2">
        <Toggle label="Owner" hint="Can manage people & access" checked={roleOwner} onChange={setRoleOwner} />
        <Toggle label="Expense Share" hint="Counts in expense splits" checked={inSplits} onChange={setInSplits} />
        <Toggle label="Traveller" hint="Can hold documents (visa, tickets)" checked={isTraveller} onChange={setIsTraveller} />
      </div>
    </Modal>
  )
}

function Toggle({ label, hint, checked, onChange, disabled }) {
  return (
    <button type="button" onClick={() => !disabled && onChange(!checked)} disabled={disabled}
      className="flex items-center justify-between w-full py-1.5 text-left disabled:opacity-50">
      <span>
        <span className="block text-sm font-medium text-slate-600">{label}</span>
        {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
      </span>
      <span className={`shrink-0 w-9 h-5 rounded-full p-0.5 transition-colors ${checked ? 'bg-[#f15a29]' : 'bg-slate-300'}`}>
        <span className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  )
}
