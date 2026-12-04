// FR1.1: the mobile number must be in international format, e.g. +971 50 123 4567.
// Mirrors the server rule (server/lib/mobile.js) so the form can warn before sending.
export const MOBILE_HINT = 'Enter your mobile number with the country code, e.g. +971 50 123 4567.'

// Returns "+971501234567", or null if the value is not a valid international number.
export function normalizeMobile(value) {
  let s = String(value ?? '').trim()
  if (s.startsWith('00')) s = '+' + s.slice(2)
  if (!s.startsWith('+')) return null
  if (/[^\d\s().-]/.test(s.slice(1))) return null
  const digits = s.slice(1).replace(/\D/g, '')
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null
}
