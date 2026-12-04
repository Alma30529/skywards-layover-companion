import { request, NETWORK_MESSAGE } from './auth'

// GET /admin/bookings with optional { search, status, tier, category }. Read-only: there is no write call here.
export async function getAdminBookings(filters = {}) {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value) qs.set(key, value)
  const r = await request('GET', `/admin/bookings${qs.size ? `?${qs}` : ''}`)
  if (r.status === 0) r.data = { error: NETWORK_MESSAGE }
  else if (!r.ok) r.data = { ...r.data, error: r.data.message || r.data.error || 'Something went wrong. Try again.' }
  return r
}
