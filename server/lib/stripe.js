const { LayoverError } = require('../layover/errors')

let client

// One shared Stripe client. maxNetworkRetries gives NFR5: the SDK retries failed calls up to 3 times
// and re-sends the same idempotency key, so a retry can never create a second session or charge.
function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) {
    throw new LayoverError('PAYMENTS_UNAVAILABLE', 'Payments are not available right now.', 503)
  }
  // DR2: no real payment is ever processed. Refuse anything that is not a test-mode key.
  if (!key.startsWith('sk_test_')) {
    throw new LayoverError('PAYMENTS_UNAVAILABLE', 'Payments are only available in test mode.', 503)
  }
  if (!client) client = require('stripe')(key, { maxNetworkRetries: 3 })
  return client
}

module.exports = { getStripe }
