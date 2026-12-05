import { request, NETWORK_MESSAGE } from './auth'

async function call(method, path, body) {
  const r = await request(method, path, body)
  if (r.status === 0) r.data = { error: NETWORK_MESSAGE }
  else if (!r.ok) {
    r.data = {
      ...r.data,
      error: r.data?.message || r.data?.error || 'Something went wrong. Try again.',
    }
  }
  return r
}

export const getMyBookings = () => call('GET', '/bookings')
export const completeBooking = (bookingId) => call('POST', `/bookings/${bookingId}/complete`)