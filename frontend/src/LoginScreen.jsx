import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { api, setToken } from './api'
import VNMark from './components/Logo'

const ERR = {
  denied:   "That Google account isn't on the trip's guest list. Pick your personal account (not a work one), or ask the trip owner to add you.",
  inactive: "Your access has been turned off. Ask the trip owner.",
  oauth:    "Google sign-in didn't complete — please try again.",
  noemail:  "Couldn't read a verified email from that Google account.",
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.4 29.3 35 24 35c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.3 5.1 29.4 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21c10.5 0 20-7.6 20-21 0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 13 24 13c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.3 5.1 29.4 3 24 3 16 3 9.1 7.6 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 45c5.2 0 10-2 13.6-5.2l-6.3-5.3C29.2 35.9 26.7 37 24 37c-5.3 0-9.7-2.6-11.3-7l-6.5 5C9 40.3 15.9 45 24 45z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.1 5.5l6.3 5.3C39.9 36 44 30.6 44 24c0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  )
}

export default function LoginScreen({ config = {} }) {
  const showGoogle = config.google !== false
  const showLocal  = config.local !== false

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState(ERR[new URLSearchParams(window.location.search).get('auth_error')] || '')

  const google = () => { window.location.href = '/api/auth/google/login' }

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError(''); setBusy(true)
    try {
      const { token } = await api.login(username.trim(), password)
      setToken(token)
      window.location.replace('/')
    } catch (err) {
      setError(err.message || 'Sign-in failed')
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen relative flex flex-col items-center justify-center px-4 overflow-hidden"
      style={{ background: 'linear-gradient(135deg, #eef1f7 0%, #ffffff 46%, #eafaf7 100%)' }}>

      <div className="relative w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#f15a29] via-[#f6b93b] to-[#15406e]" />
          <div className="p-8">
            <div className="flex items-center justify-center gap-2.5 mb-7">
              <VNMark size={38} />
              <span className="text-2xl font-bold text-[#15406e] leading-none">Vietnam Trip</span>
            </div>

            <h1 className="text-2xl font-bold text-[#15406e] text-center m-0">Welcome</h1>
            <p className="text-sm text-slate-500 text-center mt-2 mb-7">
              Sign in to split expenses with the crew.
            </p>

            {error && (
              <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-5">
                {error}
              </div>
            )}

            {showGoogle && (
              <button onClick={google}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#15406e] shadow-sm active:scale-95 transition-all">
                <GoogleG /> Continue with Google
              </button>
            )}

            {showGoogle && showLocal && (
              <div className="flex items-center gap-3 my-5">
                <div className="h-px bg-slate-200 flex-1" />
                <span className="text-xs text-slate-400">or use a password</span>
                <div className="h-px bg-slate-200 flex-1" />
              </div>
            )}

            {showLocal && (
              <form onSubmit={submit} className="space-y-3 text-left">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Username</label>
                  <input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-400/50 focus:border-orange-400" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Password</label>
                  <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-400/50 focus:border-orange-400" />
                </div>
                <button type="submit" disabled={busy}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-sm font-semibold text-white shadow-sm active:scale-95 transition-all disabled:opacity-60">
                  {busy && <Loader2 size={16} className="animate-spin" />}
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-slate-400 mt-5">
          Vietnam Trip · splitting costs, not friendships · access by invitation
        </p>
      </div>
    </div>
  )
}
