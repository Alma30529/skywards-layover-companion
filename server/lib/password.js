// FR1.4: rules for changing a password while logged in.
const MIN_PASSWORD = 8

// Returns null when the change is allowed, or { error, message } to send back with a 400.
function checkPasswordChange(currentPassword, newPassword) {
  const current = String(currentPassword ?? '')
  const next = String(newPassword ?? '')
  if (!current) {
    return { error: 'current_required', message: 'Enter your current password.' }
  }
  if (next.length < MIN_PASSWORD) {
    return { error: 'weak', message: `New password must be at least ${MIN_PASSWORD} characters.` }
  }
  if (next === current) {
    return { error: 'same_password', message: 'Choose a password different from your current one.' }
  }
  return null
}

module.exports = { checkPasswordChange, MIN_PASSWORD }
