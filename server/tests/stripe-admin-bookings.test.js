// Unit tests for: Stripe checkout, Stripe webhook, My Bookings and points award, Admin bookings.
// Everything outside the code under test is stubbed (database, Stripe, PNR lookup), so these run
// with `npm test` and need no database, no Stripe key and no network.
process.env.JWT_SECRET = 'unit-test-secret'
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_unit_test'
delete process.env.POINTS_PER_BOOKING

const { test, describe, before, after, beforeEach } = require('node:test')
const assert = require('node:assert')
const http = require('node:http')
const express = require('express')
const { signToken } = require('../lib/token')

// ---- stub database: every query is recorded, and `handler` decides the answer ----
let calls = []
let handler = async () => ({ rows: [], rowCount: 0 })
const record = async (sql, params) => {
  calls.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params })
  return handler(String(sql), params)
}
const fakePool = {
  query: record,
  connect: async () => ({ query: record, release() {} }),
}
require.cache[require.resolve('../db')] = { id: 'db', filename: require.resolve('../db'), loaded: true, exports: fakePool }

// ---- stub Stripe SDK for the webhook (it calls require('stripe')(key) on every request) ----
let stripeStub
require.cache[require.resolve('stripe')] = { id: 'stripe', filename: require.resolve('stripe'), loaded: true, exports: () => stripeStub }

const checkout = require('../checkout/checkoutService')
const layoverService = require('../layover/connectionService')

const sqlCalls = (re) => calls.filter((c) => re.test(c.sql))
const quiet = () => {
  const keep = { log: console.log, warn: console.warn, error: console.error }
  console.log = console.warn = console.error = () => {}
  return () => Object.assign(console, keep)
}
const serve = (mount, router) =>
  new Promise((resolve) => {
    const app = express()
    if (mount === '/webhook') app.use(mount, router)
    else app.use(express.json()), app.use(mount, router)
    const server = http.createServer(app).listen(0, () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` }))
  })
const tokenFor = (id, role) => signToken({ sub: id, role }, process.env.JWT_SECRET)
const bearer = (t) => ({ Authorization: `Bearer ${t}` })

beforeEach(() => {
  calls = []
  handler = async () => ({ rows: [], rowCount: 0 })
})

// =====================================================================================
// Checkout service (FR4.1, FR4.2, FR5.1)
// =====================================================================================
describe('checkout service', () => {
  const connection = {
    bookable: true, state: 'full', usableMinutes: 600, pnr: 'B9D4LN', cabinClass: 'First', backAtGate: '10:00',
    inbound: { id: 3 }, outbound: { id: 6 },
  }
  const ACTIVITIES = {
    2: { id: 2, name: 'Dubai Museum at Al Fahidi Fort', category: 'culture', price_aed: 25, duration_min: 90, travel_min_one_way: 35, zone: 'landside' },
    4: { id: 4, name: 'Jumeirah Mosque Guided Visit', category: 'culture', price_aed: 30, duration_min: 75, travel_min_one_way: 25, zone: 'landside' },
    18: { id: 18, name: 'Airside Duty Free Browse', category: 'shopping', price_aed: 0, duration_min: 45, travel_min_one_way: 0, zone: 'airside' },
  }
  let nextBooking
  let pendingRows
  const realResolve = layoverService.resolveByPnr
  before(() => { layoverService.resolveByPnr = async () => connection })
  after(() => { layoverService.resolveByPnr = realResolve })

  beforeEach(() => {
    nextBooking = 100
    pendingRows = []
    handler = async (sql, params) => {
      if (/FROM activities WHERE id = ANY/.test(sql)) return { rows: params[0].filter((i) => ACTIVITIES[i]).map((i) => ACTIVITIES[i]) }
      if (/JOIN connections c ON c.id = b.connection_id/.test(sql)) return { rows: [] } // nothing booked yet
      if (/FROM users u LEFT JOIN skywards_records/.test(sql)) return { rows: [{ id: 2, name: 'Passenger A', skywards_number: 'EK 0000 0001', tier: 'Silver' }] }
      if (/SELECT activity_id, stripe_session_id FROM bookings/.test(sql)) return { rows: pendingRows }
      if (/SELECT id FROM connections/.test(sql)) return { rows: [{ id: 7 }] }
      if (/INSERT INTO bookings/.test(sql)) return { rows: [{ id: nextBooking++ }] }
      return { rows: [] }
    }
  })

  const fakeStripe = (over = {}) => {
    const s = {
      created: [], expired: [], retrieved: [],
      checkout: {
        sessions: {
          create: async (params, opts) => { s.created.push({ params, opts }); return { id: `cs_test_new${s.created.length}`, url: `https://checkout.stripe.com/pay/cs_test_new${s.created.length}` } },
          expire: async (id) => { s.expired.push(id) },
          retrieve: async (id) => { s.retrieved.push(id); return over.retrieve ? over.retrieve(id) : { id, status: 'open', url: `https://checkout.stripe.com/pay/${id}` } },
        },
      },
    }
    if (over.create) s.checkout.sessions.create = over.create
    return s
  }
  const body = { pnr: 'B9D4LN', activityIds: [2, 4] }

  test('preview total is calculated from database prices and ignores a total sent by the client', async () => {
    const r = await checkout.previewCheckout(fakePool, 2, { ...body, totalAed: 1, amount: 1 })
    assert.strictEqual(r.totalAed, 55)
    assert.deepStrictEqual(r.items.map((i) => i.priceAed), [25, 30])
    assert.strictEqual(r.tier, 'Silver')
    assert.strictEqual(r.currency, 'AED')
  })

  test('preview of a caution layover is refused before anything is written', async () => {
    layoverService.resolveByPnr = async () => ({ ...connection, bookable: false, state: 'caution' })
    await assert.rejects(checkout.previewCheckout(fakePool, 2, body), { code: 'LAYOVER_TOO_SHORT' })
    layoverService.resolveByPnr = async () => connection
    assert.strictEqual(sqlCalls(/INSERT|UPDATE|DELETE/).length, 0)
  })

  test('creates one pending booking per activity and ONE Stripe session in fils', async () => {
    const stripe = fakeStripe()
    const r = await checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com/')
    assert.strictEqual(r.url, 'https://checkout.stripe.com/pay/cs_test_new1')
    assert.strictEqual(sqlCalls(/INSERT INTO bookings/).length, 2)
    assert.ok(sqlCalls(/INSERT INTO bookings/).every((c) => /'pending'/.test(c.sql)))
    assert.strictEqual(stripe.created.length, 1)
    const p = stripe.created[0].params
    assert.strictEqual(p.mode, 'payment')
    assert.deepStrictEqual(p.line_items.map((l) => l.price_data.unit_amount), [2500, 3000])
    assert.strictEqual(p.line_items[0].price_data.currency, 'aed')
    assert.strictEqual(p.metadata.booking_ids, '100,101')
    assert.strictEqual(p.client_reference_id, '2')
    assert.strictEqual(p.success_url, 'https://app.example.com/booking/confirmation?session_id={CHECKOUT_SESSION_ID}')
    assert.strictEqual(p.cancel_url, 'https://app.example.com/checkout?cancelled=1')
    assert.ok(sqlCalls(/UPDATE bookings SET stripe_session_id/).length === 1)
    assert.ok(sqlCalls(/^COMMIT/).length === 1)
  })

  test('a free activity gets a booking row but no Stripe line item', async () => {
    const stripe = fakeStripe()
    await checkout.createCheckoutSession(fakePool, stripe, 2, { pnr: 'B9D4LN', activityIds: [2, 18] }, 'https://app.example.com')
    assert.strictEqual(sqlCalls(/INSERT INTO bookings/).length, 2)
    assert.strictEqual(stripe.created[0].params.line_items.length, 1)
  })

  test('each attempt uses its own idempotency key', async () => {
    const stripe = fakeStripe()
    await checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com')
    await checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com')
    const [a, b] = stripe.created.map((c) => c.opts.idempotencyKey)
    assert.match(a, /^checkout-100-101-/)
    assert.notStrictEqual(a, b)
  })

  test('the same itinerary still open at Stripe is reused (no second session, no new rows)', async () => {
    pendingRows = [{ activity_id: 2, stripe_session_id: 'cs_test_old' }, { activity_id: 4, stripe_session_id: 'cs_test_old' }]
    const stripe = fakeStripe()
    const r = await checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com')
    assert.deepStrictEqual(r, { url: 'https://checkout.stripe.com/pay/cs_test_old', sessionId: 'cs_test_old' })
    assert.strictEqual(stripe.created.length, 0)
    assert.strictEqual(sqlCalls(/INSERT INTO bookings/).length, 0)
  })

  test('a different itinerary expires the old Stripe session and deletes its pending rows', async () => {
    pendingRows = [{ activity_id: 2, stripe_session_id: 'cs_test_old' }]
    const stripe = fakeStripe()
    await checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com')
    assert.deepStrictEqual(stripe.expired, ['cs_test_old'])
    const del = sqlCalls(/DELETE FROM bookings/)
    assert.strictEqual(del.length, 1)
    assert.deepStrictEqual(del[0].params, ['cs_test_old'])
    assert.match(del[0].sql, /status = 'pending'/)
    assert.strictEqual(stripe.created.length, 1)
  })

  test('an itinerary already paid at Stripe (webhook not here yet) goes to the confirmation page', async () => {
    pendingRows = [{ activity_id: 2, stripe_session_id: 'cs_test_paid' }, { activity_id: 4, stripe_session_id: 'cs_test_paid' }]
    const stripe = fakeStripe({ retrieve: async (id) => ({ id, status: 'complete' }) })
    const r = await checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com')
    assert.strictEqual(r.url, 'https://app.example.com/booking/confirmation?session_id=cs_test_paid')
    assert.strictEqual(stripe.created.length, 0)
    assert.strictEqual(sqlCalls(/DELETE/).length, 0)
  })

  test('if the old session cannot be expired its pending rows are kept and the call fails safely', async () => {
    pendingRows = [{ activity_id: 2, stripe_session_id: 'cs_test_old' }]
    const stripe = fakeStripe()
    stripe.checkout.sessions.expire = async () => { throw Object.assign(new Error('network'), { code: 'api_connection_error' }) }
    await assert.rejects(checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com'), /network/)
    assert.strictEqual(sqlCalls(/DELETE/).length, 0)
    assert.strictEqual(stripe.created.length, 0)
  })

  test('if Stripe fails to create the session nothing is saved', async () => {
    const stripe = fakeStripe({ create: async () => { throw new Error('stripe down') } })
    await assert.rejects(checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com'), /stripe down/)
    assert.strictEqual(sqlCalls(/^ROLLBACK/).length, 1)
    assert.strictEqual(sqlCalls(/^COMMIT/).length, 0)
  })

  test('if saving fails after Stripe created the session, that session is expired', async () => {
    const stripe = fakeStripe()
    const base = handler
    handler = async (sql, params) => {
      if (/UPDATE bookings SET stripe_session_id/.test(sql)) throw new Error('db down')
      return base(sql, params)
    }
    await assert.rejects(checkout.createCheckoutSession(fakePool, stripe, 2, body, 'https://app.example.com'), /db down/)
    assert.deepStrictEqual(stripe.expired, ['cs_test_new1'])
    assert.strictEqual(sqlCalls(/^ROLLBACK/).length, 1)
  })

  describe('confirmation', () => {
    const row = (o) => ({
      id: 1, amount_aed: 25, status: 'paid', card_last4: '4242', activity_name: 'Dubai Museum', category: 'culture',
      inbound_flight: 'EK203', outbound_flight: 'EK150', cabin_class: 'Economy', departure_time: '2026-12-01 11:30', ...o,
    })
    const withRows = (rows) => {
      handler = async (sql) => (/FROM users u LEFT JOIN/.test(sql) ? { rows: [{ id: 2, name: 'Passenger A', skywards_number: 'EK 0000 0001', tier: 'Silver' }] } : { rows })
    }

    test('a badly formed session id is rejected without touching the database', async () => {
      await assert.rejects(checkout.getConfirmation(fakePool, 2, 'abc'), { code: 'INVALID_SESSION', status: 404 })
      await assert.rejects(checkout.getConfirmation(fakePool, 2, undefined), { code: 'INVALID_SESSION' })
      assert.strictEqual(calls.length, 0)
    })

    test('the query is limited to the logged-in passenger', async () => {
      withRows([row({})])
      await checkout.getConfirmation(fakePool, 2, 'cs_test_a1')
      const q = calls.find((c) => /FROM bookings b/.test(c.sql))
      assert.match(q.sql, /b\.user_id = \$2/)
      assert.deepStrictEqual(q.params, ['cs_test_a1', 2])
    })

    test('a session with no bookings for this passenger is not found', async () => {
      withRows([])
      await assert.rejects(checkout.getConfirmation(fakePool, 2, 'cs_test_b1'), { code: 'BOOKING_NOT_FOUND', status: 404 })
    })

    test('status stays pending until every booking is marked paid by the webhook', async () => {
      withRows([row({ status: 'pending', card_last4: null }), row({ id: 2, status: 'paid' })])
      assert.strictEqual((await checkout.getConfirmation(fakePool, 2, 'cs_test_a1')).status, 'pending')
      withRows([row({}), row({ id: 2, status: 'completed' })])
      assert.strictEqual((await checkout.getConfirmation(fakePool, 2, 'cs_test_a1')).status, 'paid')
    })

    test('shows total, tier, card digits and the time to be back at the gate', async () => {
      withRows([row({}), row({ id: 2, amount_aed: 30, activity_name: 'Jumeirah Mosque' })])
      const r = await checkout.getConfirmation(fakePool, 2, 'cs_test_a1')
      assert.strictEqual(r.totalAed, 55)
      assert.strictEqual(r.tier, 'Silver')
      assert.strictEqual(r.cardLast4, '4242')
      assert.strictEqual(r.backAtGate, '10:00') // 11:30 departure minus the 90-minute buffer
      assert.strictEqual(r.route, 'EK203 to EK150')
      assert.strictEqual(r.bookings.length, 2)
    })
  })
})

// =====================================================================================
// Stripe webhook (FR5.1)
// =====================================================================================
describe('stripe webhook', () => {
  let srv, restore, retrieveCalls
  const event = (type, obj) => JSON.stringify({ id: 'evt_1', type, data: { object: obj } })
  const paid = { id: 'cs_test_1', payment_status: 'paid', payment_intent: 'pi_1' }
  const send = (body, sig = 'good') =>
    fetch(`${srv.url}/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(sig ? { 'Stripe-Signature': sig } : {}) }, body })

  before(async () => { restore = quiet(); srv = await serve('/webhook', require('../routes/Webhook')) })
  after(() => { restore(); srv.server.close() })
  beforeEach(() => {
    retrieveCalls = 0
    stripeStub = {
      webhooks: {
        constructEvent: (raw, sig, secret) => {
          assert.ok(Buffer.isBuffer(raw), 'the webhook must receive the raw body')
          assert.strictEqual(secret, 'whsec_unit_test')
          if (sig !== 'good') throw new Error('bad signature')
          return JSON.parse(raw.toString())
        },
      },
      paymentIntents: { retrieve: async () => { retrieveCalls++; return { latest_charge: { payment_method_details: { card: { last4: '4242' } } } } } },
    }
    handler = async () => ({ rows: [], rowCount: 1 })
  })

  test('a request with no signature is rejected and changes nothing', async () => {
    const r = await send(event('checkout.session.completed', paid), null)
    assert.strictEqual(r.status, 400)
    assert.strictEqual(await r.text(), 'Invalid signature')
    assert.strictEqual(calls.length, 0)
  })

  test('a request with a wrong signature is rejected and changes nothing', async () => {
    const r = await send(event('checkout.session.completed', paid), 't=1,v1=abc')
    assert.strictEqual(r.status, 400)
    assert.strictEqual(calls.length, 0)
  })

  test('a verified paid session marks only its PENDING bookings Paid and stores payment ref and last four', async () => {
    const r = await send(event('checkout.session.completed', paid))
    assert.strictEqual(r.status, 200)
    const u = sqlCalls(/UPDATE bookings/)
    assert.strictEqual(u.length, 1)
    assert.match(u[0].sql, /SET status = 'paid'/)
    assert.match(u[0].sql, /status = 'pending'/) // a Paid or Completed booking is never touched again
    assert.deepStrictEqual(u[0].params, ['pi_1', '4242', 'cs_test_1'])
  })

  test('a session that is not paid yet changes nothing', async () => {
    const r = await send(event('checkout.session.completed', { ...paid, payment_status: 'unpaid' }))
    assert.strictEqual(r.status, 200)
    assert.strictEqual(sqlCalls(/^UPDATE/).length, 0)
  })

  test('if card details cannot be read the booking is still marked Paid', async () => {
    stripeStub.paymentIntents.retrieve = async () => { throw new Error('stripe down') }
    const r = await send(event('checkout.session.completed', paid))
    assert.strictEqual(r.status, 200)
    assert.deepStrictEqual(sqlCalls(/UPDATE bookings/)[0].params, ['pi_1', null, 'cs_test_1'])
  })

  test('a repeated event for a booking that is no longer pending is answered 200 and changes no row', async () => {
    handler = async () => ({ rows: [], rowCount: 0 })
    const r = await send(event('checkout.session.completed', paid))
    assert.strictEqual(r.status, 200)
    assert.match(sqlCalls(/UPDATE bookings/)[0].sql, /status = 'pending'/)
  })

  test('other Stripe event types are ignored', async () => {
    const r = await send(event('payment_intent.created', { id: 'pi_1' }))
    assert.strictEqual(r.status, 200)
    assert.strictEqual(calls.length, 0)
    assert.strictEqual(retrieveCalls, 0)
  })

  test('a database failure answers 500 so Stripe will retry', async () => {
    handler = async () => { throw new Error('db down') }
    assert.strictEqual((await send(event('checkout.session.completed', paid))).status, 500)
  })
})

// =====================================================================================
// My Bookings and points award (FR4.3, FR4.7)
// =====================================================================================
describe('my bookings and completion', () => {
  let srv, restore
  const pass = tokenFor(2, 'passenger')
  const post = (id, t = pass) => fetch(`${srv.url}/bookings/${id}/complete`, { method: 'POST', headers: bearer(t) })
  const booking = (o) => ({ id: 9, user_id: 2, status: 'paid', ...o })
  const completeHandler = ({ booking: b = booking({}), ledger = [], skywards = 'EK 0000 0001', balance = 1300 } = {}) =>
    async (sql) => {
      if (/FOR UPDATE/.test(sql)) return { rows: b ? [b] : [] }
      if (/FROM points_ledger/.test(sql)) return { rows: ledger }
      if (/SELECT skywards_number/.test(sql)) return { rows: skywards ? [{ skywards_number: skywards }] : [] }
      if (/UPDATE skywards_records/.test(sql)) return { rows: balance === null ? [] : [{ points_balance: balance }] }
      return { rows: [] }
    }

  before(async () => { restore = quiet(); srv = await serve('/bookings', require('../routes/Bookings')) })
  after(() => { restore(); srv.server.close() })

  test('no token is refused (401) and an admin token is refused (403)', async () => {
    assert.strictEqual((await fetch(`${srv.url}/bookings`)).status, 401)
    assert.strictEqual((await fetch(`${srv.url}/bookings`, { headers: bearer(tokenFor(1, 'admin')) })).status, 403)
    assert.strictEqual((await post(9, tokenFor(1, 'admin'))).status, 403)
    assert.strictEqual(calls.length, 0)
  })

  test('GET /bookings lists only the logged-in passenger\'s bookings in the screen format', async () => {
    handler = async () => ({
      rows: [{
        id: 5, connection_id: 7, activity_id: 2, amount_aed: '25', status: 'paid', activity_name: 'Dubai Museum', category: 'culture', zone: 'landside',
        inbound_flight: 'EK203', outbound_flight: 'EK150', cabin_class: 'Economy', points_awarded: false,
      }],
    })
    const r = await fetch(`${srv.url}/bookings`, { headers: bearer(pass) })
    assert.strictEqual(r.status, 200)
    const { bookings } = await r.json()
    assert.deepStrictEqual(calls[0].params, [2])
    assert.match(calls[0].sql, /WHERE b\.user_id = \$1/)
    assert.deepStrictEqual(bookings[0], {
      id: 5, connectionId: 7, activityId: 2, activityName: 'Dubai Museum', category: 'culture', zone: 'landside', amountAed: 25,
      status: 'paid', inboundFlight: 'EK203', outboundFlight: 'EK150', cabinClass: 'Economy', pointsAwarded: false,
    })
  })

  test('an invalid booking id is rejected without touching the database', async () => {
    for (const id of ['abc', '0', '-3', '1.5']) {
      const r = await post(id)
      assert.strictEqual(r.status, 400)
      assert.strictEqual((await r.json()).error, 'invalid_id')
    }
    assert.strictEqual(calls.length, 0)
  })

  test('a booking that does not exist answers 404', async () => {
    handler = completeHandler({ booking: null })
    const r = await post(999)
    assert.strictEqual(r.status, 404)
    assert.strictEqual((await r.json()).error, 'not_found')
    assert.strictEqual(sqlCalls(/^UPDATE/).length, 0)
  })

  test('another passenger\'s booking cannot be completed (403)', async () => {
    handler = completeHandler({ booking: booking({ user_id: 3 }) })
    const r = await post(9)
    assert.strictEqual(r.status, 403)
    assert.strictEqual((await r.json()).error, 'forbidden')
    assert.strictEqual(sqlCalls(/^UPDATE/).length, 0)
    assert.strictEqual(sqlCalls(/^ROLLBACK/).length, 1)
  })

  test('a Pending booking cannot be completed and earns nothing', async () => {
    handler = completeHandler({ booking: booking({ status: 'pending' }) })
    const r = await post(9)
    assert.strictEqual(r.status, 400)
    assert.strictEqual((await r.json()).error, 'not_paid')
    assert.strictEqual(sqlCalls(/^(UPDATE|INSERT)/).length, 0)
  })

  test('an already Completed booking answers 409 and earns nothing again', async () => {
    handler = completeHandler({ booking: booking({ status: 'completed' }) })
    const r = await post(9)
    assert.strictEqual(r.status, 409)
    assert.strictEqual((await r.json()).error, 'already_completed')
    assert.strictEqual(sqlCalls(/^(UPDATE|INSERT)/).length, 0)
  })

  test('completing a Paid booking awards 100 points once, in one transaction', async () => {
    handler = completeHandler({ balance: 1300 })
    const r = await post(9)
    assert.strictEqual(r.status, 200)
    assert.deepStrictEqual(await r.json(), { booking: { id: 9, status: 'completed' }, pointsAwarded: 100, pointsBalance: 1300 })
    assert.deepStrictEqual(sqlCalls(/UPDATE skywards_records/)[0].params, [100, 'EK 0000 0001'])
    assert.deepStrictEqual(sqlCalls(/INSERT INTO points_ledger/)[0].params, [2, 9, 100, 1300])
    assert.strictEqual(sqlCalls(/UPDATE bookings/).length, 1)
    assert.strictEqual(sqlCalls(/^COMMIT/).length, 1)
    assert.strictEqual(sqlCalls(/^ROLLBACK/).length, 0)
  })

  test('points are never awarded twice if a ledger line already exists', async () => {
    handler = completeHandler({ ledger: [{ id: 1, points: 100, balance_after: 1300 }] })
    const r = await post(9)
    assert.strictEqual(r.status, 200)
    const j = await r.json()
    assert.strictEqual(j.pointsAwarded, 0)
    assert.strictEqual(j.pointsBalance, 1300)
    assert.strictEqual(sqlCalls(/UPDATE skywards_records/).length, 0)
    assert.strictEqual(sqlCalls(/INSERT INTO points_ledger/).length, 0)
  })

  test('a passenger with no Skywards record gets no points and the status change is rolled back', async () => {
    handler = completeHandler({ skywards: null })
    const r = await post(9)
    assert.strictEqual(r.status, 400)
    assert.strictEqual((await r.json()).error, 'missing_skywards')
    assert.strictEqual(sqlCalls(/^ROLLBACK/).length, 1)
    assert.strictEqual(sqlCalls(/^COMMIT/).length, 0)
  })
})

// =====================================================================================
// Admin bookings (FR4.5, FR4.6)
// =====================================================================================
describe('admin bookings', () => {
  let srv, restore
  const admin = tokenFor(1, 'admin')
  const get = (qs = '', t = admin) => fetch(`${srv.url}/admin/bookings${qs}`, { headers: t ? bearer(t) : {} })
  const dbRow = (o) => ({
    id: 1, passenger_name: 'Passenger A', email: 'passenger.a@skywards.test', skywards_number: 'EK 0000 0001', tier: 'Silver',
    activity_name: 'Dubai Museum', category: 'culture', amount_aed: 25, status: 'paid', card_last4: '4242',
    inbound_flight: 'EK203', outbound_flight: 'EK150', cabin_class: 'Economy', booked_at: '2026-12-01 09:00', ...o,
  })

  before(async () => { restore = quiet(); srv = await serve('/admin', require('../routes/Admin')) })
  after(() => { restore(); srv.server.close() })

  test('no token is refused (401) and a passenger token is refused (403)', async () => {
    assert.strictEqual((await get('', null)).status, 401)
    assert.strictEqual((await get('', tokenFor(2, 'passenger'))).status, 403)
    assert.strictEqual(calls.length, 0)
  })

  test('returns the table fields, with card digits or null', async () => {
    handler = async () => ({ rows: [dbRow({}), dbRow({ id: 2, status: 'completed', card_last4: null })] })
    const r = await get()
    assert.strictEqual(r.status, 200)
    const j = await r.json()
    assert.strictEqual(j.count, 2)
    assert.strictEqual(j.truncated, false)
    assert.deepStrictEqual(j.bookings[0], {
      id: 1, passengerName: 'Passenger A', email: 'passenger.a@skywards.test', skywardsNumber: 'EK 0000 0001', tier: 'Silver',
      activityName: 'Dubai Museum', category: 'culture', amountAed: 25, status: 'paid', cardLast4: '4242',
      route: 'EK203 to EK150', cabinClass: 'Economy', bookedAt: '2026-12-01 09:00',
    })
    assert.strictEqual(j.bookings[1].cardLast4, null)
  })

  test('with no filter only Paid and Completed bookings are asked for', async () => {
    handler = async () => ({ rows: [] })
    await get()
    assert.deepStrictEqual(calls[0].params, [['paid', 'completed']])
  })

  test('status, tier, category and search are passed to the query as parameters', async () => {
    handler = async () => ({ rows: [] })
    await get('?status=completed&tier=Gold&category=hotel&search=transit')
    assert.deepStrictEqual(calls[0].params.slice(0, 3), [['completed'], 'Gold', 'hotel'])
    assert.ok(calls[0].params.includes('%transit%'))
    assert.doesNotMatch(calls[0].sql, /transit/) // never pasted into the SQL text
  })

  test('an unknown filter value answers 400 INVALID_FILTER and does not query', async () => {
    for (const qs of ['?status=pending', '?tier=Bronze', '?category=spa']) {
      const r = await get(qs)
      assert.strictEqual(r.status, 400)
      assert.strictEqual((await r.json()).code, 'INVALID_FILTER')
    }
    assert.strictEqual(calls.length, 0)
  })

  test('more than 500 rows are cut to 500 and flagged as truncated', async () => {
    handler = async () => ({ rows: Array.from({ length: 501 }, (_, i) => dbRow({ id: i + 1 })) })
    const j = await (await get()).json()
    assert.strictEqual(j.count, 500)
    assert.strictEqual(j.truncated, true)
  })

  test('the admin route is strictly read-only: GET only, and writes get 404', async () => {
    const router = require('../routes/Admin')
    const methods = router.stack.filter((l) => l.route).flatMap((l) => Object.keys(l.route.methods))
    assert.deepStrictEqual([...new Set(methods)], ['get'])
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const r = await fetch(`${srv.url}/admin/bookings`, { method: m, headers: { ...bearer(admin), 'Content-Type': 'application/json' }, body: m === 'DELETE' ? undefined : '{"status":"completed"}' })
      assert.strictEqual(r.status, 404, m)
    }
    assert.strictEqual(calls.length, 0)
  })

  test('the admin query only reads (no INSERT, UPDATE or DELETE)', async () => {
    handler = async () => ({ rows: [] })
    await get('?search=a')
    assert.match(calls[0].sql, /^SELECT/)
    assert.doesNotMatch(calls[0].sql, /\b(INSERT|UPDATE|DELETE)\b/i)
  })
})
