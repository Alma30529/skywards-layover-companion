import { useState } from 'react'
import { Link } from 'react-router-dom'
import { changePassword } from '../api/profile'
import { NETWORK_MESSAGE } from '../api/auth'
import PasswordField from '../components/PasswordField'

const MIN_LENGTH = 8

// FR1.4: change the password while logged in.
export default function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setDone(false)
    if (next.length < MIN_LENGTH) {
      setError(`New password must be at least ${MIN_LENGTH} characters.`)
      return
    }
    if (next !== confirm) {
      setError('New passwords do not match.')
      return
    }
    if (next === current) {
      setError('Choose a password different from your current one.')
      return
    }
    setError('')
    setLoading(true)
    const r = await changePassword(current, next)
    setLoading(false)

    if (r.ok) {
      setCurrent('')
      setNext('')
      setConfirm('')
      setDone(true)
    } else if (r.status === 0) {
      setError(NETWORK_MESSAGE)
    } else {
      setError(r.data.message || 'Something went wrong. Try again.')
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-sm bg-white p-6">
      <Link to="/profile" className="inline-flex min-h-11 items-center text-sm font-medium underline">
        ← Back to profile
      </Link>
      <h1 className="text-2xl font-bold">Change password</h1>

      <form onSubmit={handleSubmit} className="mt-2">
        <PasswordField
          id="current"
          label="Current password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
        />
        <PasswordField
          id="new"
          label="New password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          hint={`At least ${MIN_LENGTH} characters.`}
        />
        <PasswordField
          id="confirm"
          label="Confirm new password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />

        {error && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-700">⚠ {error}</p>
        )}
        {done && (
          <p role="status" className="mt-3 rounded-lg border border-green-800 bg-green-50 p-3 text-sm font-medium text-green-900">
            ✓ Password updated. Use your new password next time you log in.
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-4 h-11 w-full rounded-lg border border-gray-800 bg-gray-200 font-medium disabled:opacity-50"
        >
          {loading ? 'Saving…' : 'Update password'}
        </button>
      </form>
    </main>
  )
}
