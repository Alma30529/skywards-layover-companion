const { test } = require('node:test')
const assert = require('node:assert')
const { parseActivityIds, validateItinerary, activityMinutes } = require('../checkout/checkoutService')
const { buildBookingsFilter } = require('../admin/bookingsQuery')

const full = { bookable: true, state: 'full', usableMinutes: 320 }
const act = (o) => ({ id: 1, name: 'A', price_aed: 100, duration_min: 60, travel_min_one_way: 30, zone: 'landside', ...o })

test('activityMinutes is the activity plus travel both ways', () => {
  assert.strictEqual(activityMinutes(act({ duration_min: 150, travel_min_one_way: 40 })), 230)
})

test('parseActivityIds removes duplicates and rejects empty or bad input', () => {
  assert.deepStrictEqual(parseActivityIds([3, '3', 5]), [3, 5])
  assert.throws(() => parseActivityIds([]), { code: 'NO_ACTIVITIES' })
  assert.throws(() => parseActivityIds(undefined), { code: 'NO_ACTIVITIES' })
  assert.throws(() => parseActivityIds([1, 'x']), { code: 'INVALID_ACTIVITIES' })
  assert.throws(() => parseActivityIds([-2]), { code: 'INVALID_ACTIVITIES' })
})

test('the total is the sum of database prices', () => {
  const r = validateItinerary({ connection: full, activities: [act({ id: 1, price_aed: 120 }), act({ id: 2, price_aed: 45, duration_min: 30 })] })
  assert.strictEqual(r.totalAed, 165)
})

test('a caution (too short) layover cannot be booked', () => {
  const c = { bookable: false, state: 'caution', usableMinutes: 30 }
  assert.throws(() => validateItinerary({ connection: c, activities: [act()] }), { code: 'LAYOVER_TOO_SHORT' })
})

test('an airside-only layover rejects landside activities', () => {
  const c = { bookable: true, state: 'airside_only', usableMinutes: 80 }
  assert.throws(() => validateItinerary({ connection: c, activities: [act({ zone: 'landside' })] }), { code: 'NOT_AIRSIDE' })
  const ok = validateItinerary({ connection: c, activities: [act({ zone: 'airside', travel_min_one_way: 0, duration_min: 45 })] })
  assert.strictEqual(ok.totalAed, 100)
})

test('an itinerary longer than the usable time is refused (FR2.5)', () => {
  const c = { ...full, usableMinutes: 100 }
  assert.throws(() => validateItinerary({ connection: c, activities: [act()] }), { code: 'DOES_NOT_FIT' }) // 60 + 60 = 120 > 100
})

test('earlier paid bookings count towards the time limit and cannot be booked twice (FR4.2)', () => {
  const c = { ...full, usableMinutes: 200 }
  const earlier = [act({ id: 9, name: 'Earlier' })] // 120 min
  assert.throws(() => validateItinerary({ connection: c, activities: [act({ id: 2 })], alreadyBooked: earlier }), { code: 'DOES_NOT_FIT' })
  assert.throws(() => validateItinerary({ connection: c, activities: [act({ id: 9 })], alreadyBooked: earlier }), { code: 'ALREADY_BOOKED' })
})

test('a free-only itinerary cannot go to Stripe, a mixed one can', () => {
  const free = act({ id: 4, price_aed: 0, duration_min: 45, travel_min_one_way: 0, zone: 'airside' })
  assert.throws(() => validateItinerary({ connection: full, activities: [free] }), { code: 'NOTHING_TO_PAY' })
  const r = validateItinerary({ connection: full, activities: [free, act({ id: 5, price_aed: 20 })] })
  assert.strictEqual(r.totalAed, 20)
})

test('admin filter: no input shows paid and completed only', () => {
  const f = buildBookingsFilter({})
  assert.deepStrictEqual(f.params, [['paid', 'completed']])
})

test('admin filter: status, tier and category are allow-listed', () => {
  const f = buildBookingsFilter({ status: 'completed', tier: 'Gold', category: 'food' })
  assert.deepStrictEqual(f.params, [['completed'], 'Gold', 'food'])
  assert.throws(() => buildBookingsFilter({ status: 'pending' }), { code: 'INVALID_FILTER' })
  assert.throws(() => buildBookingsFilter({ tier: "Gold'; DROP TABLE users;--" }), { code: 'INVALID_FILTER' })
})

test('admin filter: search is parameterised, ignores spaces in Skywards numbers and escapes wildcards', () => {
  const f = buildBookingsFilter({ search: 'EK 0000 0001' })
  assert.ok(!f.where.includes('EK 0000'))
  assert.strictEqual(f.params[1], '%EK 0000 0001%')
  assert.strictEqual(f.params[2], '%EK00000001%')
  assert.strictEqual(buildBookingsFilter({ search: '100%_' }).params[1], '%100\\%\\_%')
})

test('admin filter: a 4-digit search also matches the card, "#12" matches the booking id', () => {
  assert.ok(buildBookingsFilter({ search: '4242' }).where.includes('b.card_last4'))
  const f = buildBookingsFilter({ search: '#12' })
  assert.ok(f.where.includes('b.id ='))
  assert.ok(f.params.includes(12))
  assert.ok(!buildBookingsFilter({ search: 'souk' }).where.includes('b.id ='))
})
