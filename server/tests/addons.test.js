// Unit tests for the standalone hotel and taxi bookings (category 'hotel' / 'taxi').
// Values are the seeded rows from db/seed.sql. Pure functions only: no database, no Stripe.
const { test } = require('node:test')
const assert = require('node:assert')
const { validateItinerary } = require('../checkout/checkoutService')
const { buildBookingsFilter, CATEGORIES } = require('../admin/bookingsQuery')

const full = { bookable: true, state: 'full', usableMinutes: 185 } // K7P2QX
const airsideOnly = { bookable: true, state: 'airside_only', usableMinutes: 80 } // H2N7VD
const caution = { bookable: false, state: 'caution', usableMinutes: 30 } // T4C9WA

const hotel = (o) => ({ category: 'hotel', description: '', ...o })
const AIRSIDE_4H = hotel({ id: 25, name: 'Airside Transit Room (4 hours)', price_aed: 350, duration_min: 240, travel_min_one_way: 0, zone: 'airside' })
const GARHOUD = hotel({ id: 27, name: 'Garhoud Airport Hotel Day Room', price_aed: 280, duration_min: 240, travel_min_one_way: 15, zone: 'landside' })
const PALM = hotel({ id: 29, name: 'Palm Jumeirah Resort Suite', price_aed: 900, duration_min: 360, travel_min_one_way: 45, zone: 'landside' }) // 450 min
const TAXI = { id: 30, name: 'Standard Taxi (Round Trip)', category: 'taxi', price_aed: 120, duration_min: 60, travel_min_one_way: 30, zone: 'landside' } // 120 min
const MUSEUM = { id: 2, name: 'Dubai Museum at Al Fahidi Fort', category: 'culture', price_aed: 25, duration_min: 90, travel_min_one_way: 35, zone: 'landside' } // 160 min

test('hotel is not limited by usable time (stay longer than the layover)', () => {
  const r = validateItinerary({ connection: full, activities: [PALM] }) // 450 > 185
  assert.strictEqual(r.totalAed, 900)
})

test('hotel and taxi totals use the database price', () => {
  assert.strictEqual(validateItinerary({ connection: full, activities: [AIRSIDE_4H] }).totalAed, 350)
  assert.strictEqual(validateItinerary({ connection: full, activities: [TAXI] }).totalAed, 120)
})

test('landside hotel is allowed at the 120-minute boundary', () => {
  const boundary = { bookable: true, state: 'full', usableMinutes: 120 }
  assert.strictEqual(validateItinerary({ connection: boundary, activities: [GARHOUD] }).totalAed, 280)
})

test('airside hotel is allowed on an airside-only layover, however long the stay', () => {
  const r = validateItinerary({ connection: airsideOnly, activities: [AIRSIDE_4H] }) // 240 > 80
  assert.strictEqual(r.totalAed, 350)
})

test('landside hotel and taxi are refused on an airside-only layover', () => {
  assert.throws(() => validateItinerary({ connection: airsideOnly, activities: [GARHOUD] }), { code: 'NOT_AIRSIDE' })
  assert.throws(() => validateItinerary({ connection: airsideOnly, activities: [TAXI] }), { code: 'NOT_AIRSIDE' })
})

test('hotel and taxi are refused on a caution layover', () => {
  for (const a of [AIRSIDE_4H, GARHOUD, TAXI]) {
    assert.throws(() => validateItinerary({ connection: caution, activities: [a] }), { code: 'LAYOVER_TOO_SHORT' })
  }
})

test('an earlier paid hotel or taxi does not use up time for an activity', () => {
  const c = { ...full, usableMinutes: 200 }
  const r = validateItinerary({ connection: c, activities: [MUSEUM], alreadyBooked: [PALM, TAXI] })
  assert.strictEqual(r.totalAed, 25)
})

test('an earlier paid activity does not block a hotel or taxi', () => {
  const r = validateItinerary({ connection: full, activities: [GARHOUD, TAXI], alreadyBooked: [MUSEUM] })
  assert.strictEqual(r.totalAed, 400)
})

test('hotel and taxi minutes are not counted in the returned minutes', () => {
  const r = validateItinerary({ connection: full, activities: [MUSEUM, PALM, TAXI] })
  assert.strictEqual(r.minutes, 160) // only the museum
})

test('the same hotel or taxi cannot be booked twice for one layover', () => {
  assert.throws(() => validateItinerary({ connection: full, activities: [GARHOUD], alreadyBooked: [GARHOUD] }), { code: 'ALREADY_BOOKED' })
  assert.throws(() => validateItinerary({ connection: full, activities: [TAXI], alreadyBooked: [TAXI] }), { code: 'ALREADY_BOOKED' })
})

test('a hotel with a zero price cannot go to Stripe', () => {
  const free = { ...GARHOUD, price_aed: 0 }
  assert.throws(() => validateItinerary({ connection: full, activities: [free] }), { code: 'NOTHING_TO_PAY' })
})

test('admin filter accepts the hotel and taxi categories', () => {
  assert.ok(CATEGORIES.includes('hotel') && CATEGORIES.includes('taxi'))
  for (const cat of ['hotel', 'taxi']) {
    const f = buildBookingsFilter({ category: cat })
    assert.ok(f.params.includes(cat))
    assert.match(f.where, /a\.category = \$\d/)
  }
})

test('admin filter rejects an unknown category and a pending status', () => {
  assert.throws(() => buildBookingsFilter({ category: 'spa' }), { code: 'INVALID_FILTER' })
  assert.throws(() => buildBookingsFilter({ status: 'pending' }), { code: 'INVALID_FILTER' })
})

test('admin search finds hotels and taxis by activity name', () => {
  const f = buildBookingsFilter({ search: 'transit room' })
  assert.match(f.where, /a\.name ILIKE/)
  assert.ok(f.params.includes('%transit room%'))
})
