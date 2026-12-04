const { test } = require('node:test')
const assert = require('node:assert')
const { checkPasswordChange } = require('./password')

test('a valid change is allowed', () => {
  assert.strictEqual(checkPasswordChange('old-password', 'new-password-1'), null)
})

test('the current password is required', () => {
  assert.strictEqual(checkPasswordChange('', 'new-password-1').error, 'current_required')
  assert.strictEqual(checkPasswordChange(undefined, 'new-password-1').error, 'current_required')
})

test('a new password under 8 characters is rejected', () => {
  assert.strictEqual(checkPasswordChange('old-password', '1234567').error, 'weak')
  assert.strictEqual(checkPasswordChange('old-password', '').error, 'weak')
  assert.strictEqual(checkPasswordChange('old-password', undefined).error, 'weak')
})

test('exactly 8 characters is accepted', () => {
  assert.strictEqual(checkPasswordChange('old-password', '12345678'), null)
})

test('the new password must differ from the current one', () => {
  assert.strictEqual(checkPasswordChange('same-password', 'same-password').error, 'same_password')
})
