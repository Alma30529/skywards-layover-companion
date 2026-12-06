const { randomUUID } = require('crypto')
const { LayoverError } = require('../layover/errors')
const C = require('../layover/constants')
const ADDON_CATEGORIES = ['hotel', 'taxi']
const { parseFlightTime } = require('../layover/layoverCalculator')
const layoverService = require('../layover/connectionService')

// Stripe's smallest charge in AED is 2.00. Anything lower cannot go through Checkout.
const MIN_CHARGE_AED = 2
const CURRENCY = 'aed'
const SESSION_MINUTES = 30 // Stripe's minimum lifetime for a Checkout session

// same rule as the itinerary screen: the activity itself plus travel to and from DXB
const activityMinutes = (a) => a.duration_min + 2 * a.travel_min_one_way

const fail = (code, message, status = 400) => new LayoverError(code, message, status)

// The client only sends ids. Everything else (price, duration, zone) comes from the database.
function parseActivityIds(input) {
  const list = Array.isArray(input) ? input : []
  const ids = [...new Set(list.map(Number))]
  if (ids.length === 0) throw fail('NO_ACTIVITIES', 'Add at least one activity to your itinerary first.')
  if (ids.length > 50 || ids.some((n) => !Number.isInteger(n) || n <= 0)) {
    throw fail('INVALID_ACTIVITIES', 'Your itinerary contains an activity we do not recognise.')
  }
  return ids
}

// FR4.1: the amount is calculated here, from database prices, and never read from the request.
// FR2.5 / NFR6: refuse anything that would not fit in the usable time. Pure function, no database.
function validateItinerary({ connection, activities, alreadyBooked = [] }) {
  if (!connection.bookable) {
    throw fail('LAYOVER_TOO_SHORT', 'Your layover is too short to book activities. Stay near your gate.')
  }
  if (connection.state === C.LAYOVER_STATES.AIRSIDE_ONLY && activities.some((a) => a.zone !== 'airside')) {
    throw fail('NOT_AIRSIDE', 'With this layover only airport activities can be booked.')
  }
  const bookedIds = new Set(alreadyBooked.map((a) => a.id))
  const repeat = activities.find((a) => bookedIds.has(a.id))
  if (repeat) throw fail('ALREADY_BOOKED', `You have already booked ${repeat.name} for this layover.`, 409)

  const isTimedActivity = (a) => !ADDON_CATEGORIES.includes(a.category)  
  const minutes = [...alreadyBooked, ...activities]
    .filter(isTimedActivity)
    .reduce((sum, a) => sum + activityMinutes(a), 0)
  if (minutes > connection.usableMinutes) {
    throw fail('DOES_NOT_FIT', 'These activities do not fit in your free time. Remove one and try again.')
  }

  const totalAed = activities.reduce((sum, a) => sum + a.price_aed, 0)
  if (totalAed < MIN_CHARGE_AED) {
    throw fail('NOTHING_TO_PAY', 'This itinerary is free, so there is nothing to pay for. Add a paid activity to book.')
  }
  return { items: activities, totalAed, minutes }
}

async function getPassenger(db, userId) {
  const { rows } = await db.query(
    `SELECT u.id, u.name, u.skywards_number, s.tier
       FROM users u LEFT JOIN skywards_records s ON s.skywards_number = u.skywards_number
      WHERE u.id = $1`,
    [userId]
  )
  return rows[0]
}

// Reads everything needed to price and check an itinerary. Nothing is written.
async function loadQuote(pool, userId, pnr, rawIds) {
  const ids = parseActivityIds(rawIds)
  // The connection is rebuilt from the PNR on the server, so flight times are never taken from the browser.
  const connection = await layoverService.resolveByPnr(pool, pnr)

  const found = await pool.query(
    `SELECT id, name, category, price_aed, duration_min, travel_min_one_way, zone
       FROM activities WHERE id = ANY($1::int[])`,
    [ids]
  )
  const byId = new Map(found.rows.map((a) => [a.id, a]))
  if (byId.size !== ids.length) throw fail('ACTIVITY_NOT_FOUND', 'One of those activities no longer exists.', 404)
  const activities = ids.map((id) => byId.get(id)) // keep the itinerary order

  // FR4.2: earlier paid bookings on the same connection count towards the time limit
  const booked = await pool.query(
    `SELECT a.id, a.name, a.category, a.duration_min, a.travel_min_one_way
       FROM bookings b
       JOIN connections c ON c.id = b.connection_id
       JOIN activities a ON a.id = b.activity_id
      WHERE c.user_id = $1 AND c.inbound_flight_id = $2 AND c.outbound_flight_id = $3
        AND b.status IN ('paid', 'completed')`,
    [userId, connection.inbound.id, connection.outbound.id]
  )

  const quote = validateItinerary({ connection, activities, alreadyBooked: booked.rows })
  const passenger = await getPassenger(pool, userId)
  return { connection, passenger, ids, ...quote }
}

const publicQuote = (q) => ({
  pnr: q.connection.pnr,
  cabinClass: q.connection.cabinClass,
  backAtGate: q.connection.backAtGate,
  tier: q.passenger.tier ?? null,
  currency: 'AED',
  totalAed: q.totalAed,
  items: q.items.map((a) => ({
    activityId: a.id,
    name: a.name,
    category: a.category,
    priceAed: a.price_aed,
    minutes: activityMinutes(a),
  })),
})

// POST /checkout/preview: what the passenger will be charged, shown before they leave for Stripe
async function previewCheckout(pool, userId, { pnr, activityIds }) {
  return publicQuote(await loadQuote(pool, userId, pnr, activityIds))
}

const sameSet = (a, b) => a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',')

// NFR4: a failed or abandoned payment must restart cleanly with no partial or duplicate charge.
// Looks at this passenger's unpaid checkouts before a new one is created:
//   - the same itinerary is still open at Stripe  -> reuse it (no second session)
//   - the same itinerary was already paid at Stripe, webhook not here yet -> go to the confirmation page
//   - anything else -> expire the Stripe session, then delete its pending rows
// A pending row is only deleted once its session can no longer be paid.
async function settlePendingCheckouts(pool, stripe, userId, wantedIds, confirmationUrl) {
  const { rows } = await pool.query(
    `SELECT activity_id, stripe_session_id FROM bookings
      WHERE user_id = $1 AND status = 'pending' AND stripe_session_id IS NOT NULL ORDER BY id`,
    [userId]
  )
  const sessions = new Map()
  for (const r of rows) {
    if (!sessions.has(r.stripe_session_id)) sessions.set(r.stripe_session_id, [])
    sessions.get(r.stripe_session_id).push(r.activity_id)
  }

  for (const [sessionId, activityIds] of sessions) {
    let session = null
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId)
    } catch (err) {
      if (err.code !== 'resource_missing') throw err
    }

    if (session && session.status === 'complete') {
      if (sameSet(activityIds, wantedIds)) return { url: confirmationUrl(sessionId), sessionId }
      continue // already paid: leave its rows for the webhook
    }
    if (session && session.status === 'open') {
      if (sameSet(activityIds, wantedIds)) return { url: session.url, sessionId }
      try {
        await stripe.checkout.sessions.expire(sessionId)
      } catch (err) {
        if (err.code !== 'resource_missing') throw err // could not expire it: keep the rows, fail safely
      }
    }
    await pool.query(`DELETE FROM bookings WHERE stripe_session_id = $1 AND status = 'pending'`, [sessionId])
  }
  return null
}

async function findOrCreateConnection(client, userId, connection) {
  const args = [userId, connection.inbound.id, connection.outbound.id, connection.cabinClass]
  const existing = await client.query(
    `SELECT id FROM connections
      WHERE user_id = $1 AND inbound_flight_id = $2 AND outbound_flight_id = $3 AND cabin_class = $4
      ORDER BY id LIMIT 1`,
    args
  )
  if (existing.rows.length) return existing.rows[0].id
  const created = await client.query(
    `INSERT INTO connections (user_id, inbound_flight_id, outbound_flight_id, cabin_class)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    args
  )
  return created.rows[0].id
}

// POST /checkout/session
// 1. work out the amount on the server  2. save one 'pending' booking per activity
// 3. create ONE Stripe Checkout session  4. save its id on those bookings  -> { url }
// The webhook later finds the bookings by stripe_session_id and marks them paid.
async function createCheckoutSession(pool, stripe, userId, { pnr, activityIds }, frontendUrl) {
  const q = await loadQuote(pool, userId, pnr, activityIds)
  const base = String(frontendUrl).replace(/\/+$/, '')
  const confirmationUrl = (id) => `${base}/booking/confirmation?session_id=${encodeURIComponent(id)}`

  const reused = await settlePendingCheckouts(pool, stripe, userId, q.ids, confirmationUrl)
  if (reused) return reused

  const client = await pool.connect()
  let session = null
  try {
    await client.query('BEGIN')
    const connectionId = await findOrCreateConnection(client, userId, q.connection)

    const bookingIds = []
    for (const a of q.items) {
      const ins = await client.query(
        `INSERT INTO bookings (user_id, connection_id, activity_id, amount_aed, status)
         VALUES ($1, $2, $3, $4, 'pending') RETURNING id`,
        [userId, connectionId, a.id, a.price_aed]
      )
      bookingIds.push(ins.rows[0].id)
    }

    session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        // free activities get a booking row but no Stripe line (Stripe does not take zero-price lines)
        line_items: q.items
          .filter((a) => a.price_aed > 0)
          .map((a) => ({
            quantity: 1,
            price_data: {
              currency: CURRENCY,
              unit_amount: a.price_aed * 100, // AED amounts are in fils
              product_data: { name: a.name },
            },
          })),
        success_url: `${base}/booking/confirmation?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${base}/checkout?cancelled=1`,
        client_reference_id: String(userId),
        metadata: { user_id: String(userId), booking_ids: bookingIds.join(',') },
        expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
      },
      // NFR5: tied to the booking rows of this attempt, so a retry of the same call is the same session
      { idempotencyKey: `checkout-${bookingIds.join('-')}-${randomUUID()}` }
    )

    await client.query('UPDATE bookings SET stripe_session_id = $1 WHERE id = ANY($2::int[])', [session.id, bookingIds])
    await client.query('COMMIT')
    return { url: session.url, sessionId: session.id }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    if (session) await stripe.checkout.sessions.expire(session.id).catch(() => {}) // nothing saved, so nothing may be paid
    throw err
  } finally {
    client.release()
  }
}

// GET /checkout/confirmation?session_id=...
// Reports what the DATABASE says. 'paid' only appears once the webhook has marked the rows paid,
// because returning from Stripe is not proof of payment (FR4.1).
async function getConfirmation(pool, userId, sessionId) {
  if (!/^cs_[A-Za-z0-9_]+$/.test(String(sessionId || ''))) {
    throw fail('INVALID_SESSION', 'We could not find that booking.', 404)
  }
  // user_id is part of the query, so a passenger can only ever read their own bookings (NFR11)
  const { rows } = await pool.query(
    `SELECT b.id, b.amount_aed, b.status, b.card_last4,
            a.name AS activity_name, a.category, a.duration_min, a.travel_min_one_way,
            fi.flight_no AS inbound_flight, fo.flight_no AS outbound_flight, c.cabin_class,
            to_char(fo.scheduled_time, 'YYYY-MM-DD HH24:MI') AS departure_time
       FROM bookings b
       JOIN activities a ON a.id = b.activity_id
       JOIN connections c ON c.id = b.connection_id
       JOIN flights fi ON fi.id = c.inbound_flight_id
       JOIN flights fo ON fo.id = c.outbound_flight_id
      WHERE b.stripe_session_id = $1 AND b.user_id = $2
      ORDER BY b.id`,
    [sessionId, userId]
  )
  if (!rows.length) throw fail('BOOKING_NOT_FOUND', 'We could not find that booking.', 404)

  const passenger = await getPassenger(pool, userId)
  const first = rows[0]
  const gate = new Date(parseFlightTime(first.departure_time).getTime() - C.DEPARTURE_BUFFER_MIN * 60000)
  const hh = String(gate.getUTCHours()).padStart(2, '0')
  const mm = String(gate.getUTCMinutes()).padStart(2, '0')

  return {
    status: rows.every((r) => r.status !== 'pending') ? 'paid' : 'pending',
    passengerName: passenger.name,
    skywardsNumber: passenger.skywards_number,
    tier: passenger.tier ?? null,
    currency: 'AED',
    totalAed: rows.reduce((sum, r) => sum + r.amount_aed, 0),
    cardLast4: rows.find((r) => r.card_last4)?.card_last4?.trim() ?? null,
    route: `${first.inbound_flight} to ${first.outbound_flight}`,
    cabinClass: first.cabin_class,
    backAtGate: `${hh}:${mm}`,
    bookings: rows.map((r) => ({
      id: r.id,
      activityName: r.activity_name,
      category: r.category,
      amountAed: r.amount_aed,
      status: r.status,
    })),
  }
}

module.exports = {
  MIN_CHARGE_AED,
  activityMinutes,
  parseActivityIds,
  validateItinerary,
  previewCheckout,
  createCheckoutSession,
  getConfirmation,
}
