import { request, NETWORK_MESSAGE } from './auth'

// Turns the shared request() result into { ok, status, data } with data.error always readable text.
async function call(method, path, body) {
  const r = await request(method, path, body)
  if (r.status === 0) r.data = { error: NETWORK_MESSAGE }
  else if (!r.ok) r.data = { ...r.data, error: r.data.message || r.data.error || 'Something went wrong. Try again.' }
  return r
}

// Only the PNR and activity ids are sent. The server works out the amount itself (FR4.1).
export const previewCheckout = (pnr, activityIds) => call('POST', '/checkout/preview', { pnr, activityIds })
export const createCheckoutSession = (pnr, activityIds) => call('POST', '/checkout/session', { pnr, activityIds })
export const getConfirmation = (sessionId) =>
  call('GET', `/checkout/confirmation?session_id=${encodeURIComponent(sessionId)}`)
