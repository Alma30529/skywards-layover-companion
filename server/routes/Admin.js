const express = require('express')
const pool = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')
const { LayoverError } = require('../layover/errors')
const { buildBookingsFilter, ROW_LIMIT } = require('../admin/bookingsQuery')

const router = express.Router()

// NFR11 / FR1.5: admin only. There is deliberately no POST, PUT, PATCH or DELETE in this file:
// the admin view is strictly read-only (FR4.5) and status is set by the system, never by hand (FR4.6).
router.use(requireAuth, requireRole('admin'))

// GET /admin/bookings?search=&status=&tier=&category=
router.get('/bookings', async (req, res) => {
  try {
    const { where, params } = buildBookingsFilter(req.query)
    const { rows } = await pool.query(
      `SELECT b.id, u.name AS passenger_name, u.email, u.skywards_number, s.tier,
              a.name AS activity_name, a.category, b.amount_aed, b.status, b.card_last4,
              fi.flight_no AS inbound_flight, fo.flight_no AS outbound_flight, c.cabin_class,
              to_char(b.created_at, 'YYYY-MM-DD HH24:MI') AS booked_at
         FROM bookings b
         JOIN users u ON u.id = b.user_id
         LEFT JOIN skywards_records s ON s.skywards_number = u.skywards_number
         JOIN activities a ON a.id = b.activity_id
         JOIN connections c ON c.id = b.connection_id
         JOIN flights fi ON fi.id = c.inbound_flight_id
         JOIN flights fo ON fo.id = c.outbound_flight_id
        WHERE ${where}
        ORDER BY b.created_at DESC, b.id DESC
        LIMIT ${ROW_LIMIT + 1}`,
      params
    )
    const truncated = rows.length > ROW_LIMIT
    const list = rows.slice(0, ROW_LIMIT).map((r) => ({
      id: r.id,
      passengerName: r.passenger_name,
      email: r.email,
      skywardsNumber: r.skywards_number,
      tier: r.tier ?? null,
      activityName: r.activity_name,
      category: r.category,
      amountAed: r.amount_aed,
      status: r.status,
      cardLast4: r.card_last4 ? r.card_last4.trim() : null,
      route: `${r.inbound_flight} to ${r.outbound_flight}`,
      cabinClass: r.cabin_class,
      bookedAt: r.booked_at,
    }))
    res.json({ bookings: list, count: list.length, truncated })
  } catch (err) {
    if (err instanceof LayoverError) return res.status(err.status).json({ error: err.message, code: err.code })
    console.error('Admin bookings error:', err.message)
    res.status(500).json({ error: 'Something went wrong. Try again.' })
  }
})

module.exports = router
