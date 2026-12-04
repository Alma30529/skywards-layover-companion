const express = require('express')
const pool = require('../db')
const { requireAuth, requireRole } = require('../middleware/auth')
const { buildLedger } = require('../lib/ledger')

const router = express.Router()

// GET /points/ledger   (passenger only)
// -> { balance, openingBalance, entries: [{ id, activityName, points, balanceAfter, date }] }  newest first
// to_char keeps the date as plain text so node-postgres never shifts it by time zone.
router.get('/ledger', requireAuth, requireRole('passenger'), async (req, res) => {
  try {
    const bal = await pool.query(
      `SELECT s.points_balance
         FROM users u JOIN skywards_records s ON s.skywards_number = u.skywards_number
        WHERE u.id = $1`, [req.user.id])
    const { rows } = await pool.query(
      `SELECT l.id, a.name AS activity_name, l.points, l.balance_after,
              to_char(l.created_at, 'YYYY-MM-DD') AS date
         FROM points_ledger l
         JOIN bookings b   ON b.id = l.booking_id
         JOIN activities a ON a.id = b.activity_id
        WHERE l.user_id = $1
        ORDER BY l.created_at DESC, l.id DESC`, [req.user.id])
    res.json(buildLedger(bal.rows[0]?.points_balance, rows))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'server', message: 'Something went wrong. Try again.' })
  }
})

module.exports = router
