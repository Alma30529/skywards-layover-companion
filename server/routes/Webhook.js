const express = require('express')
const pool = require('../db')

const router = express.Router()

// Stripe signs the raw body, so this route must use express.raw (not express.json)
router.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY)

  let event
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    )
  } catch (err) {
    console.error('Webhook signature check failed:', err.message)
    return res.status(400).send('Invalid signature')
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object
    try {
      const intent = await stripe.paymentIntents.retrieve(session.payment_intent, {
        expand: ['latest_charge'],
      })
      const last4 = intent.latest_charge?.payment_method_details?.card?.last4 || null

      const result = await pool.query(
        `UPDATE bookings
            SET status = 'paid', stripe_payment_ref = $1, card_last4 = $2
          WHERE stripe_session_id = $3 AND status = 'pending'`,
        [session.payment_intent, last4, session.id]
      )
      console.log('Webhook: session', session.id, 'bookings updated:', result.rowCount)
    } catch (err) {
      console.error('Webhook processing failed:', err.message)
      return res.status(500).send('Processing failed')
    }
  }

  res.json({ received: true })
})

module.exports = router
