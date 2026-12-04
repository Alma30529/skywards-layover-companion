// Skywards tier badge (FR1.6, FR4.1). Display only: the tier never changes prices, earn rate or content.
const STYLE = {
  Blue: 'bg-blue-700 text-white',
  Silver: 'bg-stone-300 text-stone-900',
  Gold: 'bg-amber-400 text-amber-950',
  Platinum: 'bg-slate-800 text-white',
}

export default function TierBadge({ tier, className = '' }) {
  if (!tier) return null
  return (
    <span
      aria-label={`Skywards tier: ${tier}`}
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${STYLE[tier] ?? 'bg-stone-200 text-stone-900'} ${className}`}
    >
      {tier}
    </span>
  )
}
