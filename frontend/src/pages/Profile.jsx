import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { formatPoints } from '../profile/format'

// US-03 / FR1.6: Skywards details, personal info, and links to the ledger and change password.
export default function Profile() {
  const { user, logout, refreshUser } = useAuth()
  const navigate = useNavigate()

  // points can change after an activity is completed, so re-read them when this screen opens
  useEffect(() => {
    refreshUser()
  }, [refreshUser])

  const row = 'flex min-h-11 items-center justify-between rounded-lg border border-gray-400 px-3 font-medium'

  return (
    <main className="mx-auto min-h-screen max-w-sm bg-white p-6">
      <Link to="/passenger" className="inline-flex min-h-11 items-center text-sm font-medium underline">
        ← Back
      </Link>
      <h1 className="text-2xl font-bold">Profile</h1>

      <section aria-label="Skywards membership" className="mt-4 rounded-lg border border-gray-800 bg-gray-100 p-4">
        <p className="text-xs font-medium text-gray-600">Skywards number</p>
        <p className="text-lg font-bold">{user.skywardsNumber}</p>
        <div className="mt-3 flex items-end justify-between">
          <div>
            <p className="text-xs font-medium text-gray-600">Tier</p>
            <span className="mt-1 inline-block rounded-full border border-gray-800 px-3 py-0.5 text-sm font-medium">
              {user.tier ?? 'Not set'}
            </span>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-gray-600">Points balance</p>
            <p className="text-xl font-bold">{formatPoints(user.pointsBalance)} pts</p>
          </div>
        </div>
      </section>

      <section aria-label="Personal information" className="mt-6">
        <h2 className="text-sm font-medium text-gray-600">Personal information</h2>
        <dl className="mt-2 divide-y divide-gray-300 rounded-lg border border-gray-400">
          <div className="px-3 py-2">
            <dt className="text-xs text-gray-600">Name</dt>
            <dd className="font-medium">{user.name}</dd>
          </div>
          <div className="px-3 py-2">
            <dt className="text-xs text-gray-600">Email</dt>
            <dd className="font-medium break-all">{user.email}</dd>
          </div>
          <div className="px-3 py-2">
            <dt className="text-xs text-gray-600">Mobile number</dt>
            <dd className="font-medium">{user.mobileNumber ?? 'Not added'}</dd>
          </div>
        </dl>
      </section>

      <nav aria-label="Account" className="mt-6 space-y-3">
        <Link to="/points" className={row}>
          <span>Points ledger</span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link to="/change-password" className={row}>
          <span>Change password</span>
          <span aria-hidden="true">›</span>
        </Link>
      </nav>

      <button
        onClick={() => {
          logout()
          navigate('/login')
        }}
        className="mt-6 h-11 w-full rounded-lg border border-gray-800 font-medium"
      >
        Log out
      </button>
    </main>
  )
}
