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
import SettleView from './views/SettleView'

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
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  const [trips, setTrips] = useState(null)
  const [tripId, setTripId] = useState(null)
  const [members, setMembers] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [showNewTrip, setShowNewTrip] = useState(false)
  const [switchOpen, setSwitchOpen] = useState(false)
  const [rates, setRates] = useState(null)
  const [ratesDate, setRatesDate] = useState(null)

  const bump = () => setRefreshKey(k => k + 1)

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

  useEffect(() => {
    if (!authed) return
    api.trips().then(ts => { setTrips(ts); setTripId(id => id || ts[0]?.id || null) }).catch(() => setTrips([]))
    api.fxRates().then(d => { setRates(d.inr_per_unit); setRatesDate(d.date) }).catch(() => {})
  }, [authed])

  const refreshRates = async () => {
    try { const d = await api.fxRefresh(); setRates(d.inr_per_unit); setRatesDate(d.date) } catch { /* keep old */ }
  }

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
  const initials = (user?.name || user?.email || 'Y').trim().charAt(0).toUpperCase()

  const onTripCreated = (t) => {
    setShowNewTrip(false)
    api.trips().then(ts => { setTrips(ts); setTripId(t.id); setTab('people') })
  }

  return (
    <div className="min-h-screen">
      <div className="max-w-5xl mx-auto px-3 md:px-6 py-3 md:py-5">

        {/* ── Header: logo + user, orange top accent, scrolling tab nav ── */}
        <header className="bg-white rounded-2xl shadow-sm border border-slate-200 border-t-4 border-t-[#f15a29] mb-4 relative z-50">
          <div className="px-4 md:px-6 py-3 flex items-center gap-2.5">
            <VNMark size={34} className="shrink-0" />
            <h1 className="text-lg md:text-xl font-bold text-[#0d2b52] leading-none m-0">Vietnam Trip</h1>
            <div className="flex-1" />
            <div className="relative shrink-0">
              <button onClick={() => setUserMenuOpen(o => !o)}
                className="flex items-center gap-3 rounded-full hover:bg-slate-50 pl-3 pr-1.5 py-1 transition-all">
                <div className="text-right hidden sm:block leading-tight">
                  <div className="text-sm font-bold text-[#0d2b52]">{user?.name || 'You'}</div>
                  {user?.email && <div className="text-xs text-slate-500 max-w-[180px] truncate">{user.email}</div>}
                </div>
                <div className="w-10 h-10 rounded-full bg-[#f15a29] text-white flex items-center justify-center text-sm font-bold ring-2 ring-orange-200 shrink-0">
                  {initials}
                </div>
              </button>
              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-xl border border-slate-100 z-50 p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-[#f15a29] text-white flex items-center justify-center text-base font-bold shrink-0">{initials}</div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#0d2b52] truncate">{user?.name || 'You'}</div>
                        {user?.email && <div className="text-xs text-slate-500 truncate">{user.email}</div>}
                      </div>
                    </div>
                    <div className="border-t border-slate-100 my-3" />
                    <span className="inline-block text-xs font-semibold px-2.5 py-1 rounded-full border border-slate-200 text-[#15406e]">
                      {user?.role === 'owner' ? 'Owner' : 'Member'}
                    </span>
                    {config?.auth_enabled && (
                      <>
                        <div className="border-t border-slate-100 my-3" />
                        <button onClick={signOut}
                          className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-all">
                          <LogOut size={15} /> Sign out
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <nav className="px-2 md:px-4 flex items-center gap-1 border-t border-slate-100 overflow-x-auto no-scrollbar">
            {NAV.map(({ key, label, icon: Icon }) => (
              <button key={key} onClick={() => setTab(key)}
                className={`flex items-center gap-2 px-3 md:px-4 py-3 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 -mb-px transition-all
                  ${tab === key ? 'border-[#f15a29] text-[#f15a29]' : 'border-transparent text-slate-500 hover:text-[#0d2b52]'}`}>
                <Icon size={16} />{label}
              </button>
            ))}
          </nav>
        </header>

        {/* ── Content ── */}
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
                <div><h2 className="section-title">{(NAV.find(n => n.key === tab) || NAV[0]).label}</h2></div>
              </div>
              {currentTrip && tab === 'expenses' && <ExpensesView trip={currentTrip} members={members} onChange={bump} refreshKey={refreshKey} rates={rates} />}
              {currentTrip && tab === 'balances' && <BalancesView trip={currentTrip} refreshKey={refreshKey} />}
              {currentTrip && tab === 'people'   && <PeopleView trip={currentTrip} key={refreshKey} />}
              {currentTrip && tab === 'settle'   && <SettleView trip={currentTrip} members={members} rates={rates} refreshKey={refreshKey} onChange={bump} />}
            </section>
          </>
        )}
      </div>

      {showNewTrip && <CreateTripModal onClose={() => setShowNewTrip(false)} onCreated={onTripCreated} />}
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
              className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-50 ${t.id === trip?.id ? 'font-bold text-[#f15a29]' : 'text-slate-600'}`}>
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
      <div className="w-14 h-14 rounded-2xl bg-[var(--teal-soft)] text-[#f15a29] flex items-center justify-center mb-4">
        <PlaneTakeoff size={26} />
      </div>
      <p className="font-semibold text-slate-600">Start your first trip</p>
      <p className="text-sm mt-1 max-w-xs">Create a trip, add the crew, then log expenses as you go.</p>
      <button onClick={onNew} className="mt-5 flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#f15a29] hover:bg-[#d94e1f]">
        <Plus size={16} /> New trip
      </button>
    </div>
  )
}
