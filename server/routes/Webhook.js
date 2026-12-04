
const express = require('express')
const pool = require('../db')

const router = express.Router()

// Stripe signs the raw body, so this route must use express.raw (not express.json).
router.post('/', express.raw({ type: 'application/json' }), async (req, res) => {
  console.log('WEBHOOK ROUTE HIT')
  console.log(
    'Stripe signature:',
    req.headers['stripe-signature'] ? 'Present' : 'Missing'
  )

  let stripe
  try {
    stripe = require('stripe')(process.env.STRIPE_SECRET_KEY)
  } catch (err) {
    console.error('Could not initialize Stripe:', err.message)
    return res.status(500).send('Stripe initialization failed')
  }

  let event

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    )

    console.log('WEBHOOK SIGNATURE VERIFIED:', event.type)
  } catch (err) {
    console.error('Webhook signature check failed:', err.message)
    return res.status(400).send('Invalid signature')
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object

    console.log('Checkout session received:', session.id)
    console.log('Payment status:', session.payment_status)

    try {
      // Only mark bookings paid when Stripe confirms payment.
      if (session.payment_status !== 'paid') {
        console.log('Webhook: payment not yet completed:', session.id)
        return res.json({ received: true })
      }

      let last4 = null

      // Card details are optional; retrieval must not block confirmation.
      if (session.payment_intent) {
        try {
          const intent = await stripe.paymentIntents.retrieve(
            session.payment_intent,
            { expand: ['latest_charge'] }
          )

          last4 =
            intent.latest_charge?.payment_method_details?.card?.last4 || null
        } catch (err) {
          console.error('Could not retrieve card details:', err.message)
        }
      }

      const result = await pool.query(
        `UPDATE bookings
            SET status = 'paid',
                stripe_payment_ref = $1,
                card_last4 = $2
          WHERE stripe_session_id = $3
            AND status = 'pending'`,
        [session.payment_intent || null, last4, session.id]
      )

      console.log(
        'Webhook: session',
        session.id,
        'bookings updated:',
        result.rowCount
      )

      if (result.rowCount === 0) {
        console.warn(
          'No pending booking matched this Stripe session:',
          session.id
        )
      }
    } catch (err) {
      console.error('Webhook processing failed:', err.message)
      return res.status(500).send('Processing failed')
    }
  } else {
    console.log('Ignoring Stripe event:', event.type)
  }

  return res.json({ received: true })
})

module.exports = router
