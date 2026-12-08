// Money formatting. Decimals/symbols mirror the backend's money.py.
const DEC = { INR: 2, USD: 2, VND: 0 }
const SYM = { INR: '₹', USD: '$', VND: '₫' }

export const CCY_LIST = ['INR', 'USD', 'VND']
export const sym = (ccy) => SYM[ccy] || ''

export function fmt(amount, ccy) {
  const d = DEC[ccy] ?? 2
  const locale = ccy === 'INR' ? 'en-IN' : 'en-US'
  const n = Number(amount || 0).toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d })
  return `${SYM[ccy] || ''}${n}`
}

// Signed, for balances (+ is owed to you, − you owe).
export function fmtSigned(amount, ccy) {
  const s = amount > 0 ? '+' : amount < 0 ? '−' : ''
  return s + fmt(Math.abs(amount), ccy)
}

export function approxINR(amount, ccy, rates) {
  const r = rates?.[ccy]
  if (r == null || ccy === 'INR') return ''
  return `≈ ₹${Math.round(Math.abs(amount) * r).toLocaleString('en-IN')}`
}

export function fmtDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  } catch { return iso }
}
