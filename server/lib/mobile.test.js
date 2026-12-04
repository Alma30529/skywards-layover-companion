const { test } = require('node:test')
const assert = require('node:assert')
const { normalizeMobile } = require('./mobile')

test('a clean international number is returned unchanged', () => {
  assert.strictEqual(normalizeMobile('+971501234567'), '+971501234567')
})

test('spaces, dashes, dots and brackets are removed', () => {
  assert.strictEqual(normalizeMobile('+971 50 123 4567'), '+971501234567')
  assert.strictEqual(normalizeMobile('+971-50-123-4567'), '+971501234567')
  assert.strictEqual(normalizeMobile('+971 (50) 123.4567'), '+971501234567')
  assert.strictEqual(normalizeMobile('  +92 300 1234567  '), '+923001234567')
})

test('a leading 00 counts as the plus sign', () => {
  assert.strictEqual(normalizeMobile('00971501234567'), '+971501234567')
  assert.strictEqual(normalizeMobile('00 92 300 1234567'), '+923001234567')
})

test('local numbers without a country code are rejected', () => {
  assert.strictEqual(normalizeMobile('0501234567'), null)
  assert.strictEqual(normalizeMobile('03001234567'), null)
  assert.strictEqual(normalizeMobile('501234567'), null)
})

test('too short or too long is rejected (8 to 15 digits)', () => {
  assert.strictEqual(normalizeMobile('+1234567'), null) // 7 digits
  assert.strictEqual(normalizeMobile('+12345678'), '+12345678') // 8 digits: shortest allowed
  assert.strictEqual(normalizeMobile('+123456789012345'), '+123456789012345') // 15 digits: longest allowed
  assert.strictEqual(normalizeMobile('+1234567890123456'), null) // 16 digits
})

test('letters and symbols are rejected', () => {
  assert.strictEqual(normalizeMobile('+971 50 abc 4567'), null)
  assert.strictEqual(normalizeMobile('+971#501234567'), null)
  assert.strictEqual(normalizeMobile('+971+501234567'), null)
})

test('the country code cannot start with 0', () => {
  assert.strictEqual(normalizeMobile('+0501234567'), null)
})

test('empty or missing input is rejected', () => {
  for (const v of ['', '   ', undefined, null]) assert.strictEqual(normalizeMobile(v), null)
})
