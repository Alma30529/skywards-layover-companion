// FR1.1: the mobile number is stored in international format, e.g. +971501234567.
// Accepts "+971 50 123 4567", "00971-50-123-4567" or "+971 (50) 123.4567" and returns "+971501234567",
// or null when it is not a valid international number (country code first, 8 to 15 digits in total).
// A local number such as 0501234567 is rejected because we cannot tell which country it is from.
function normalizeMobile(value) {
  let s = String(value ?? '').trim()
  if (s.startsWith('00')) s = '+' + s.slice(2)
  if (!s.startsWith('+')) return null
  if (/[^\d\s().-]/.test(s.slice(1))) return null // only digits and common separators after the +
  const digits = s.slice(1).replace(/\D/g, '')
  return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null
}

const MOBILE_HINT = 'Enter your mobile number with the country code, e.g. +971 50 123 4567.'

module.exports = { normalizeMobile, MOBILE_HINT }
