import { useEffect, useState } from 'react'
import {
  Receipt, Scale, HandCoins, Users, LogOut, Loader2, Plus, PlaneTakeoff,
} from 'lucide-react'
import { api, getToken, setToken } from './api'
import VNMark from './components/Logo'
import LoginScreen from './LoginScreen'

// Adopt a token handed back in the URL fragment by the Google callback (#token=...),
// then scrub it from the address bar so it's never bookmarked or logged.
function adoptFragmentToken() {
  if (window.location.hash.startsWith('#token=')) {
    const t = window.location.hash.slice('#token='.length)
    if (t) setToken(t)
    history.replaceState(null, '', window.location.pathname + window.location.search)
  }
}

const NAV = [
  { key: 'expenses', label: 'Expenses', icon: Receipt },
  { key: 'balances', label: 'Balances', icon: Scale },
  { key: 'settle',   label: 'Settle up', icon: HandCoins },
  { key: 'people',   label: 'People', icon: Users, ownerOnly: true },
]

export default function App() {
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState(null)
  const [user, setUser] = useState(null)
  const [tab, setTab] = useState('expenses')

  useEffect(() => {
    adoptFragmentToken()
    ;(async () => {
      try {
        const cfg = await api.authConfig()
        setConfig(cfg)
        if (cfg.auth_enabled) {
          if (getToken()) {
            try { setUser(await api.me()) } catch { setToken(null) }
          }
        } else {
          // Dev / open mode — no login gate.
          setUser({ name: 'You', role: 'owner', email: '' })
        }
      } catch {
        setConfig({ auth_enabled: false })
        setUser({ name: 'You', role: 'owner', email: '' })
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400">
        <Loader2 className="animate-spin" />
      </div>
    )
  }

  if (config?.auth_enabled && !user) {
    return <LoginScreen config={config} />
  }

  const signOut = () => { setToken(null); window.location.replace('/') }
  const nav = NAV.filter(n => !n.ownerOnly || user?.role === 'owner')
  const current = nav.find(n => n.key === tab) || nav[0]

  return (
    <div className="min-h-screen md:flex">
      {/* ── Desktop sidebar ── */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:shrink-0 md:min-h-screen px-3 py-5 gap-1
                        border-r border-[var(--border)] bg-white/70 backdrop-blur">
        <div className="flex items-center gap-2.5 px-2 mb-6">
          <VNMark size={34} />
          <div className="leading-tight">
            <div className="font-bold text-[#15406e]">Vietnam Trip</div>
            <div className="text-[11px] text-slate-400">split &amp; settle</div>
          </div>
        </div>
        {nav.map(n => (
          <NavButton key={n.key} item={n} active={tab === n.key} onClick={() => setTab(n.key)} />
        ))}
        <div className="mt-auto px-2 pt-4 border-t border-[var(--border)]">
          <UserChip user={user} onSignOut={signOut} showSignOut={config?.auth_enabled} />
        </div>
      </aside>

      {/* ── Main column ── */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top bar */}
        <header className="md:hidden sticky top-0 z-10 flex items-center justify-between px-4 h-14
                           bg-white/80 backdrop-blur border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <VNMark size={28} />
            <span className="font-bold text-[#15406e]">Vietnam Trip</span>
          </div>
          {config?.auth_enabled && (
            <button onClick={signOut} className="text-slate-400 hover:text-slate-600 p-1.5" aria-label="Sign out">
              <LogOut size={18} />
            </button>
          )}
        </header>

        <main className="flex-1 px-4 md:px-8 py-5 md:py-8 pb-24 md:pb-8 max-w-4xl w-full mx-auto">
          <TripBar />
          <section className="mt-5">
            <div className="section-head">
              <span className="section-bar" />
              <div>
                <h2 className="section-title">{current.label}</h2>
                <p className="section-sub">Phase 2 — the real {current.label.toLowerCase()} view lands here next.</p>
              </div>
            </div>
            <Placeholder item={current} />
          </section>
        </main>

        {/* Mobile bottom nav */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-white/90 backdrop-blur
                        border-t border-[var(--border)] flex">
          {nav.map(n => {
            const Icon = n.icon
            const active = tab === n.key
            return (
              <button key={n.key} onClick={() => setTab(n.key)}
                className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold
                  ${active ? 'text-[#0ea5a3]' : 'text-slate-400'}`}>
                <Icon size={20} />
                {n.label}
              </button>
            )
          })}
        </nav>
      </div>
    </div>
  )
}

function NavButton({ item, active, onClick }) {
  const Icon = item.icon
  return (
    <button onClick={onClick}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors
        ${active ? 'bg-[var(--teal-soft)] text-[#0ea5a3]' : 'text-slate-500 hover:bg-slate-100'}`}>
      <Icon size={18} /> {item.label}
    </button>
  )
}

function UserChip({ user, onSignOut, showSignOut }) {
  const initial = (user?.name || user?.email || '?').trim().charAt(0).toUpperCase()
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-8 h-8 rounded-full bg-[#15406e] text-white flex items-center justify-center text-sm font-bold">
        {initial}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-700 truncate">{user?.name || 'You'}</div>
        {user?.role === 'owner' && <div className="text-[11px] text-slate-400">Owner</div>}
      </div>
      {showSignOut && (
        <button onClick={onSignOut} className="text-slate-400 hover:text-slate-600 p-1" aria-label="Sign out">
          <LogOut size={16} />
        </button>
      )}
    </div>
  )
}

function TripBar() {
  const [trips, setTrips] = useState(null)
  useEffect(() => { api.trips().then(setTrips).catch(() => setTrips([])) }, [])
  return (
    <div className="panel-navy px-5 py-4 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <PlaneTakeoff size={22} className="opacity-90" />
        <div>
          <div className="font-bold text-lg leading-tight">
            {trips === null ? 'Loading…' : (trips[0]?.name || 'Vietnam 2026')}
          </div>
          <div className="text-[12px] text-white/70">
            {trips === null ? '' : `${trips.length} trip${trips.length === 1 ? '' : 's'} · tap to switch (Phase 2)`}
          </div>
        </div>
      </div>
      <button disabled
        className="flex items-center gap-1.5 text-sm font-semibold bg-white/15 px-3 py-1.5 rounded-lg opacity-70 cursor-not-allowed">
        <Plus size={16} /> New trip
      </button>
    </div>
  )
}

function Placeholder({ item }) {
  const Icon = item.icon
  return (
    <div className="glass p-10 flex flex-col items-center text-center text-slate-400">
      <div className="w-14 h-14 rounded-2xl bg-[var(--teal-soft)] text-[#0ea5a3] flex items-center justify-center mb-4">
        <Icon size={26} />
      </div>
      <p className="font-semibold text-slate-500">{item.label} coming soon</p>
      <p className="text-sm mt-1 max-w-xs">
        Foundation is live — sign-in, the responsive shell and the data model are in place.
        Building this view next.
      </p>
    </div>
  )
}
