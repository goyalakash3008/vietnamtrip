import { useEffect, useState } from 'react'

const features = [
  {
    icon: '🧾',
    title: 'Log every expense',
    text: 'Pho, cab fares, the Ha Long cruise — add it in seconds.',
  },
  {
    icon: '⚖️',
    title: 'Split it fairly',
    text: 'Equally, by shares, or exact amounts. However the group rolls.',
  },
  {
    icon: '🤝',
    title: 'Settle up easy',
    text: 'See who owes whom, trimmed to the fewest transfers.',
  },
]

export default function App() {
  const [apiOk, setApiOk] = useState<boolean | null>(null)

  useEffect(() => {
    fetch('/api/health')
      .then((r) => setApiOk(r.ok))
      .catch(() => setApiOk(false))
  }, [])

  const state = apiOk === null ? 'wait' : apiOk ? 'up' : 'down'
  const label =
    apiOk === null ? 'Checking services…' : apiOk ? 'API online' : 'Static preview'

  return (
    <main className="page">
      <div className="aurora" aria-hidden="true" />
      <section className="card">
        <p className="eyebrow">🇻🇳 Vietnam 2026</p>
        <h1>
          <span>Vietnam Trip</span>
          <span className="accent">Coming soon</span>
        </h1>
        <p className="lede">
          Splitting costs, not friendships. A little Splitwise for our crew —
          track what everyone spends and settle up without the maths.
        </p>

        <ul className="features">
          {features.map((f) => (
            <li key={f.title}>
              <span className="fi" aria-hidden="true">
                {f.icon}
              </span>
              <div>
                <strong>{f.title}</strong>
                <span>{f.text}</span>
              </div>
            </li>
          ))}
        </ul>

        <footer className="foot">
          <span className="dot" data-state={state} aria-hidden="true" />
          <span>{label}</span>
          <span className="sep">·</span>
          <span>vn.goyalakash.com</span>
        </footer>
      </section>
    </main>
  )
}
