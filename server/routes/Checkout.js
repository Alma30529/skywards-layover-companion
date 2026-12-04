const express = require('express')
const pool = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')
const { LayoverError } = require('../layover/errors')
const { getStripe } = require('../lib/stripe')
const checkout = require('../checkout/checkoutService')

const router = express.Router()

// NFR11 / FR1.5: booking and payment are passenger-only, and every query is scoped to req.user.id
router.use(requireAuth, requireRole('passenger'))

const handle = (fn) => async (req, res) => {
  try {
    res.json(await fn(req))
  } catch (err) {
    if (err instanceof LayoverError) {
      return res.status(err.status).json({ error: err.message, code: err.code })
    }
    console.error('Checkout error:', err.message)
    res.status(500).json({ error: 'Something went wrong. Try again.' })
  }
}

// Where Stripe sends the passenger back to: our Vercel site. Set FRONTEND_URL in Railway.
const frontendUrl = () => process.env.FRONTEND_URL || 'http://localhost:5173'

// POST /checkout/preview  { pnr, activityIds }
// -> the server-calculated total and line items, for the review screen
router.post('/preview', handle((req) => checkout.previewCheckout(pool, req.user.id, req.body || {})))

// POST /checkout/session  { pnr, activityIds }
// -> { url }  the Stripe-hosted checkout page. The amount is never read from the request.
router.post('/session', handle((req) =>
  checkout.createCheckoutSession(pool, getStripe(), req.user.id, req.body || {}, frontendUrl())
))

// GET /checkout/confirmation?session_id=cs_...
// -> the booking summary. status stays 'pending' until the webhook has marked it paid.
router.get('/confirmation', handle((req) => checkout.getConfirmation(pool, req.user.id, req.query.session_id)))

module.exports = router
