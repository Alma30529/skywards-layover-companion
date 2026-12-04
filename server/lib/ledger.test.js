const { test } = require('node:test')
const assert = require('node:assert')
const { buildLedger } = require('./ledger')

const rows = [
  { id: 2, activity_name: 'Dubai Museum at Al Fahidi Fort', points: 25, balance_after: 1345, date: '2026-12-02' },
  { id: 1, activity_name: 'Old Dubai Souks Walk', points: 120, balance_after: 1320, date: '2026-12-01' },
]

test('no ledger lines: balance is the opening balance', () => {
  assert.deepStrictEqual(buildLedger(1200, []), { balance: 1200, openingBalance: 1200, entries: [] })
})

test('entries keep their order and are renamed for the frontend', () => {
  const l = buildLedger(1345, rows)
  assert.strictEqual(l.entries.length, 2)
  assert.deepStrictEqual(l.entries[0], {
    id: 2, activityName: 'Dubai Museum at Al Fahidi Fort', points: 25, balanceAfter: 1345, date: '2026-12-02',
  })
  assert.strictEqual(l.entries[1].activityName, 'Old Dubai Souks Walk')
})

test('opening balance plus the earned points equals the current balance', () => {
  const l = buildLedger(1345, rows)
  assert.strictEqual(l.openingBalance, 1200)
  assert.strictEqual(l.openingBalance + l.entries.reduce((s, e) => s + e.points, 0), l.balance)
})

test('a missing balance counts as zero', () => {
  assert.strictEqual(buildLedger(null, []).balance, 0)
  assert.strictEqual(buildLedger(undefined, []).openingBalance, 0)
})

test('numbers that arrive as strings are converted', () => {
  const l = buildLedger('100', [{ id: 1, activity_name: 'X', points: '40', balance_after: '100', date: '2026-12-01' }])
  assert.strictEqual(l.entries[0].points, 40)
  assert.strictEqual(l.openingBalance, 60)
})
