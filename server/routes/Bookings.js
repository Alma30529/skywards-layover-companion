const express = require('express')
const pool = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')

const router = express.Router()
const POINTS_PER_BOOKING = Math.max(1, Number(process.env.POINTS_PER_BOOKING) || 100)

router.use(requireAuth, requireRole('passenger'))

// GET /bookings  (passenger only)
// Lists Pending, Paid, and Completed bookings for the logged-in passenger,
// including multiple bookings within the same layover.
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT b.id,
              b.connection_id,
              b.activity_id,
              b.amount_aed,
              b.status,
              a.name AS activity_name,
              a.category,
              a.zone,
              fi.flight_no AS inbound_flight,
              fo.flight_no AS outbound_flight,
              c.cabin_class,
              EXISTS (
                SELECT 1 FROM points_ledger l WHERE l.booking_id = b.id
              ) AS points_awarded
         FROM bookings b
         JOIN activities a ON a.id = b.activity_id
         LEFT JOIN connections c ON c.id = b.connection_id
         LEFT JOIN flights fi ON fi.id = c.inbound_flight_id
         LEFT JOIN flights fo ON fo.id = c.outbound_flight_id
        WHERE b.user_id = $1
        ORDER BY COALESCE(b.connection_id, 0) DESC, b.id DESC`,
      [req.user.id]
    )

    res.json({
      bookings: rows.map((r) => ({
        id: r.id,
        connectionId: r.connection_id,
        activityId: r.activity_id,
        activityName: r.activity_name,
        category: r.category,
        zone: r.zone,
        amountAed: Number(r.amount_aed),
        status: r.status,
        inboundFlight: r.inbound_flight || null,
        outboundFlight: r.outbound_flight || null,
        cabinClass: r.cabin_class || null,
        pointsAwarded: Boolean(r.points_awarded),
      })),
    })
  } catch (err) {
    console.error('GET /bookings error:', err)
    res.status(500).json({ error: 'server', message: 'Something went wrong. Try again.' })
  }
})

// POST /bookings/:id/complete  (passenger only)
// Marks a Paid booking as Completed and awards fixed points once.
router.post('/:id/complete', async (req, res) => {
  const bookingId = Number(req.params.id)
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return res.status(400).json({ error: 'invalid_id', message: 'Invalid booking ID.' })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const found = await client.query(
      `SELECT id, user_id, status
         FROM bookings
        WHERE id = $1
          FOR UPDATE`,
      [bookingId]
    )

    if (!found.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'not_found', message: 'Booking not found.' })
    }

    const booking = found.rows[0]
    if (booking.user_id !== req.user.id) {
      await client.query('ROLLBACK')
      return res.status(403).json({ error: 'forbidden', message: 'You cannot update another passenger’s booking.' })
    }

    if (booking.status === 'pending') {
      await client.query('ROLLBACK')
      return res.status(400).json({
        error: 'not_paid',
        message: 'Only paid bookings can be marked completed.',
      })
    }

    if (booking.status === 'completed') {
      await client.query('ROLLBACK')
      return res.status(409).json({
        error: 'already_completed',
        message: 'This booking has already been marked completed.',
      })
    }

    await client.query(
      `UPDATE bookings
          SET status = 'completed'
        WHERE id = $1`,
      [bookingId]
    )

    // Guard against awarding points more than once for the same booking
    const existingLedger = await client.query(
      `SELECT id, points, balance_after
         FROM points_ledger
        WHERE booking_id = $1`,
      [bookingId]
    )

    let pointsAwarded = 0
    let newBalance = null

    if (!existingLedger.rows.length) {
      const userRes = await client.query(
        `SELECT skywards_number
           FROM users
          WHERE id = $1`,
        [req.user.id]
      )
      const skywardsNumber = userRes.rows[0]?.skywards_number

      if (!skywardsNumber) {
        await client.query('ROLLBACK')
        return res.status(400).json({
          error: 'missing_skywards',
          message: 'No Skywards record is linked to this account.',
        })
      }

      const balRes = await client.query(
        `UPDATE skywards_records
            SET points_balance = COALESCE(points_balance, 0) + $1
          WHERE skywards_number = $2
        RETURNING points_balance`,
        [POINTS_PER_BOOKING, skywardsNumber]
      )

      if (!balRes.rows.length) {
        await client.query('ROLLBACK')
        return res.status(404).json({
          error: 'skywards_not_found',
          message: 'Skywards record not found.',
        })
      }

      newBalance = Number(balRes.rows[0].points_balance)
      pointsAwarded = POINTS_PER_BOOKING

      await client.query(
        `INSERT INTO points_ledger (user_id, booking_id, points, balance_after)
         VALUES ($1, $2, $3, $4)`,
        [req.user.id, bookingId, pointsAwarded, newBalance]
      )
    } else {
      newBalance = Number(existingLedger.rows[0].balance_after)
    }

    await client.query('COMMIT')

    res.json({
      booking: {
        id: bookingId,
        status: 'completed',
      },
      pointsAwarded,
      pointsBalance: newBalance,
    })
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('POST /bookings/:id/complete error:', err)
    res.status(500).json({ error: 'server', message: 'Something went wrong. Try again.' })
  } finally {
    client.release()
  }
})

module.exports = router