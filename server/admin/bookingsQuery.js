const { LayoverError } = require('../layover/errors')

// Admin sees only bookings that have really been paid (FR4.6: status is Paid or Completed).
const STATUSES = ['paid', 'completed']
const TIERS = ['Blue', 'Silver', 'Gold', 'Platinum']
const CATEGORIES = ['culture', 'food', 'shopping', 'relaxation', 'hotel', 'taxi']
const ROW_LIMIT = 500

// "100%" must search for the text 100%, not match everything
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

const oneOf = (value, allowed, label) => {
  if (value === undefined || value === '') return null
  if (!allowed.includes(value)) throw new LayoverError('INVALID_FILTER', `Unknown ${label}.`)
  return value
}

// Turns ?search=&status=&tier=&category= into a parameterised WHERE clause.
// Search matches (case-insensitive, partial): passenger name, email, Skywards number
// (spaces ignored), activity name, inbound or outbound flight number.
// Exact matches: booking id ("12" or "#12") and the last four card digits ("4242").
function buildBookingsFilter(query = {}) {
  const status = oneOf(query.status, STATUSES, 'status')
  const tier = oneOf(query.tier, TIERS, 'tier')
  const category = oneOf(query.category, CATEGORIES, 'category')
  const search = String(query.search || '').trim().slice(0, 100)

  const where = [`b.status = ANY($1::text[])`]
  const params = [status ? [status] : STATUSES]
  const add = (value) => params.push(value) && `$${params.length}`

  if (tier) where.push(`s.tier = ${add(tier)}`)
  if (category) where.push(`a.category = ${add(category)}`)

  if (search) {
    const like = add(`%${escapeLike(search)}%`)
    const likeNoSpaces = add(`%${escapeLike(search.replace(/\s+/g, ''))}%`)
    const parts = [
      `u.name ILIKE ${like}`,
      `u.email ILIKE ${like}`,
      `replace(u.skywards_number, ' ', '') ILIKE ${likeNoSpaces}`,
      `a.name ILIKE ${like}`,
      `fi.flight_no ILIKE ${like}`,
      `fo.flight_no ILIKE ${like}`,
    ]
    if (/^#?\d{1,9}$/.test(search)) parts.push(`b.id = ${add(Number(search.replace('#', '')))}`)
    if (/^\d{4}$/.test(search)) parts.push(`b.card_last4 = ${add(search)}`)
    where.push(`(${parts.join(' OR ')})`)
  }
  return { where: where.join(' AND '), params }
}

module.exports = { buildBookingsFilter, STATUSES, TIERS, CATEGORIES, ROW_LIMIT }
