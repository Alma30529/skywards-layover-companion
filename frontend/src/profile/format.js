// Small display helpers for the profile and points screens.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// 1250 -> "1,250"
export function formatPoints(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n.toLocaleString('en-US') : '0'
}

// 100 -> "+100", -40 -> "-40"
export function formatSigned(value) {
  const n = Number(value) || 0
  return n < 0 ? `-${formatPoints(Math.abs(n))}` : `+${formatPoints(n)}`
}

// "2026-12-01" -> "1 Dec 2026". Done by hand (no Date object) so time zones can never shift the day.
export function formatDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''))
  if (!m) return ''
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}
