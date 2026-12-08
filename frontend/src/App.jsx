import { useEffect, useState } from 'react'
import {
  Receipt, Scale, HandCoins, Users, LogOut, Loader2, Plus, PlaneTakeoff, ChevronDown,
} from 'lucide-react'
import { api, getToken, setToken } from './api'
import VNMark from './components/Logo'
import LoginScreen from './LoginScreen'
import CreateTripModal from './components/CreateTripModal'
import RatesStrip from './components/RatesStrip'
import ExpensesView from './views/ExpensesView'
import BalancesView from './views/BalancesView'
import PeopleView from './views/PeopleView'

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
  { key: 'people',   label: 'People', icon: Users },
]

export default function App() {
  const [loading, setLoading] = useState(true)
  const [config, setConfig] = useState(null)
  const [user, setUser] = useState(null)
  const [tab, setTab] = useState('expenses')

  const [trips, setTrips] = useState(null)
  const [tripId, setTripId] = useState(null)
  const [members, setMembers] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [showNewTrip, setShowNewTrip] = useState(false)
  const [switchOpen, setSwitchOpen] = useState(false)
  const [rates, setRates] = useState(null)
  const [ratesDate, setRatesDate] = useState(null)

  const bump = () => setRefreshKey(k => k + 1)

  // Auth bootstrap
  useEffect(() => {
    adoptFragmentToken()
    ;(async () => {
      try {
        const cfg = await api.authConfig(); setConfig(cfg)
        if (cfg.auth_enabled) {
          if (getToken()) { try { setUser(await api.me()) } catch { setToken(null) } }
        } else { setUser({ name: 'You', role: 'owner', email: '' }) }
      } catch { setConfig({ auth_enabled: false }); setUser({ name: 'You', role: 'owner', email: '' }) }
      finally { setLoading(false) }
    })()
  }, [])

  const authed = !config?.auth_enabled || !!user

  // Load trips once authed
  useEffect(() => {
    if (!authed) return
    api.trips().then(ts => {
      setTrips(ts)
      setTripId(id => id || ts[0]?.id || null)
    }).catch(() => setTrips([]))
    api.fxRates().then(d => { setRates(d.inr_per_unit); setRatesDate(d.date) }).catch(() => {})
  }, [authed])

  const refreshRates = async () => {
    try { const d = await api.fxRefresh(); setRates(d.inr_per_unit); setRatesDate(d.date) } catch { /* keep old */ }
  }

  // Load current trip's members (payer dropdowns, split lists)
  useEffect(() => {
    if (!tripId) { setMembers([]); return }
    api.trip(tripId).then(t => setMembers(t.members || [])).catch(() => setMembers([]))
  }, [tripId, refreshKey])

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400"><Loader2 className="animate-spin" /></div>
  }
  if (config?.auth_enabled && !user) return <LoginScreen config={config} />

  const signOut = () => { setToken(null); window.location.replace('/') }
  const currentTrip = trips?.find(t => t.id === tripId) || null
  const current = NAV.find(n => n.key === tab) || NAV[0]

  const onTripCreated = (t) => {
    setShowNewTrip(false)
    api.trips().then(ts => { setTrips(ts); setTripId(t.id); setTab('people') })
  }

  return (
    <div className="min-h-screen md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:shrink-0 md:min-h-screen px-3 py-5 gap-1
                        border-r border-[var(--border)] bg-white/70 backdrop-blur">
        <div className="flex items-center gap-2.5 px-2 mb-6">
          <VNMark size={34} />
          <div className="leading-tight">
            <div className="font-bold text-[#15406e]">Vietnam Trip</div>
            <div className="text-[11px] text-slate-400">split &amp; settle</div>
          </div>
        </div>
        {NAV.map(n => <NavButton key={n.key} item={n} active={tab === n.key} onClick={() => setTab(n.key)} />)}
        <div className="mt-auto px-2 pt-4 border-t border-[var(--border)]">
          <UserChip user={user} onSignOut={signOut} showSignOut={config?.auth_enabled} />
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="md:hidden sticky top-0 z-10 flex items-center justify-between px-4 h-14
                           bg-white/80 backdrop-blur border-b border-[var(--border)]">
          <div className="flex items-center gap-2"><VNMark size={28} /><span className="font-bold text-[#15406e]">Vietnam Trip</span></div>
          {config?.auth_enabled && <button onClick={signOut} className="text-slate-400 p-1.5" aria-label="Sign out"><LogOut size={18} /></button>}
        </header>

        <main className="flex-1 px-4 md:px-8 py-5 md:py-8 pb-24 md:pb-8 max-w-4xl w-full mx-auto">
          {trips === null ? (
            <div className="p-10 text-center text-slate-400"><Loader2 className="animate-spin inline" /></div>
          ) : trips.length === 0 ? (
            <EmptyTrips onNew={() => setShowNewTrip(true)} />
          ) : (
            <>
              <TripBar trip={currentTrip} trips={trips} onSwitch={(id) => { setTripId(id); setSwitchOpen(false) }}
                open={switchOpen} setOpen={setSwitchOpen} onNew={() => setShowNewTrip(true)} />
              <RatesStrip rates={rates} date={ratesDate} onRefresh={refreshRates} />
              <section className="mt-5">
                <div className="section-head">
                  <span className="section-bar" />
                  <div><h2 className="section-title">{current.label}</h2></div>
                </div>
                {currentTrip && tab === 'expenses' && <ExpensesView trip={currentTrip} members={members} onChange={bump} refreshKey={refreshKey} rates={rates} />}
                {currentTrip && tab === 'balances' && <BalancesView trip={currentTrip} refreshKey={refreshKey} />}
                {currentTrip && tab === 'people'   && <PeopleView trip={currentTrip} key={refreshKey} />}
                {tab === 'settle' && <SettlePlaceholder />}
              </section>
            </>
          )}
        </main>

        <nav className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-white/90 backdrop-blur border-t border-[var(--border)] flex">
          {NAV.map(n => {
            const Icon = n.icon, active = tab === n.key
            return (
              <button key={n.key} onClick={() => setTab(n.key)}
                className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${active ? 'text-[#0ea5a3]' : 'text-slate-400'}`}>
                <Icon size={20} />{n.label}
              </button>
            )
          })}
        </nav>
      </div>

      {showNewTrip && <CreateTripModal onClose={() => setShowNewTrip(false)} onCreated={onTripCreated} />}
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
      <div className="w-8 h-8 rounded-full bg-[#15406e] text-white flex items-center justify-center text-sm font-bold">{initial}</div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-slate-700 truncate">{user?.name || 'You'}</div>
        {user?.role === 'owner' && <div className="text-[11px] text-slate-400">Owner</div>}
      </div>
      {showSignOut && <button onClick={onSignOut} className="text-slate-400 p-1" aria-label="Sign out"><LogOut size={16} /></button>}
    </div>
  )
}

function TripBar({ trip, trips, onSwitch, open, setOpen, onNew }) {
  return (
    <div className="panel-navy px-5 py-4 flex items-center justify-between relative">
      <div className="flex items-center gap-3 min-w-0">
        <PlaneTakeoff size={22} className="opacity-90 shrink-0" />
        <div className="min-w-0">
          <button onClick={() => trips.length > 1 && setOpen(!open)} className="flex items-center gap-1.5 font-bold text-lg leading-tight">
            <span className="truncate">{trip?.name || 'Trip'}</span>
            {trips.length > 1 && <ChevronDown size={16} className="opacity-70" />}
          </button>
          <div className="text-[12px] text-white/70">{trip?.base_currency ? `home ${trip.base_currency}` : ''}</div>
        </div>
      </div>
      <button onClick={onNew} className="flex items-center gap-1.5 text-sm font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg">
        <Plus size={16} /> New trip
      </button>
      {open && trips.length > 1 && (
        <div className="absolute left-5 top-16 z-20 bg-white rounded-xl shadow-xl border border-[var(--border)] py-1 min-w-[200px]">
          {trips.map(t => (
            <button key={t.id} onClick={() => onSwitch(t.id)}
              className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-50 ${t.id === trip?.id ? 'font-bold text-[#0ea5a3]' : 'text-slate-600'}`}>
              {t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function EmptyTrips({ onNew }) {
  return (
    <div className="glass p-10 flex flex-col items-center text-center text-slate-400 mt-6">
      <div className="w-14 h-14 rounded-2xl bg-[var(--teal-soft)] text-[#0ea5a3] flex items-center justify-center mb-4">
        <PlaneTakeoff size={26} />
      </div>
      <p className="font-semibold text-slate-600">Start your first trip</p>
      <p className="text-sm mt-1 max-w-xs">Create a trip, add the crew, then log expenses as you go.</p>
      <button onClick={onNew} className="mt-5 flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#0ea5a3] hover:bg-[#0c8f8d]">
        <Plus size={16} /> New trip
      </button>
    </div>
  )
}

function SettlePlaceholder() {
  return (
    <div className="glass p-10 flex flex-col items-center text-center text-slate-400">
      <HandCoins size={26} className="text-[#0ea5a3] mb-3" />
      <p className="font-semibold text-slate-500">Settle up coming soon</p>
      <p className="text-sm mt-1 max-w-xs">Recording payments (incl. convert &amp; settle) lands in a later phase. For now, Balances shows who owes whom.</p>
    </div>
  )
}
