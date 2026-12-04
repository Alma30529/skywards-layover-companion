// US-12 / FR4.4: shape the points ledger for the screen.
// rows are newest first: { id, activity_name, points, balance_after, date }  (date is 'YYYY-MM-DD')
// balance is the passenger's current points balance (skywards_records.points_balance).
// openingBalance is what they had before the first ledger line, so the list adds up to the balance.
function buildLedger(balance, rows) {
  const current = Number(balance) || 0
  const entries = rows.map((r) => ({
    id: r.id,
    activityName: r.activity_name,
    points: Number(r.points),
    balanceAfter: Number(r.balance_after),
    date: r.date,
  }))
  const earned = entries.reduce((sum, e) => sum + e.points, 0)
  return { balance: current, openingBalance: current - earned, entries }
}

module.exports = { buildLedger }
