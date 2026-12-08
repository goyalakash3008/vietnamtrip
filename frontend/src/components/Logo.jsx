// Vietnam Trip mark — the flag's gold star on a rounded red tile. Parametric size.
export default function VNMark({ size = 40, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className}
      xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#da251d" />
      <path fill="#ffdd00"
        d="M32 13l4.6 14.1h14.8l-12 8.7 4.6 14.1L32 41.2 20 49.9l4.6-14.1-12-8.7h14.8z" />
    </svg>
  )
}
