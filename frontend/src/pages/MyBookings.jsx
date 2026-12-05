import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMyBookings, completeBooking } from '../api/bookings'

const STATUS_LABEL = {
  pending: 'Pending',
  paid: 'Paid',
  completed: 'Completed',
}

const STATUS_STYLE = {
  pending: 'bg-amber-100 text-amber-900',
  paid: 'bg-blue-100 text-blue-900',
  completed: 'bg-emerald-100 text-emerald-900',
}

export default function MyBookings() {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [banner, setBanner] = useState('')
  const [completingId, setCompletingId] = useState(null)

  async function loadBookings() {
    setLoading(true)
    setError('')
    const res = await getMyBookings()
    if (!res.ok) {
      setError(res.data?.error || 'Could not load your bookings.')
      setLoading(false)
      return
    }
    setBookings(res.data?.bookings || [])
    setLoading(false)
  }

  useEffect(() => {
    loadBookings()
  }, [])

  async function handleMarkCompleted(bookingId) {
    setCompletingId(bookingId)
    setBanner('')
    setError('')

    const res = await completeBooking(bookingId)
    if (!res.ok) {
      setError(res.data?.error || 'Could not mark booking completed.')
      setCompletingId(null)
      return
    }

    setBookings((prev) =>
      prev.map((b) =>
        b.id === bookingId ? { ...b, status: 'completed', pointsAwarded: true } : b
      )
    )

    const pts = Number(res.data?.pointsAwarded) || 0
    setBanner(
      pts > 0
        ? `Booking marked completed! Earned +${pts} Skywards points.`
        : 'Booking marked completed.'
    )
    setCompletingId(null)
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-white p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">My Bookings</h1>
        <Link to="/passenger" className="text-sm font-medium text-red-700 underline">
          Home
        </Link>
      </div>

      <p className="mt-1 text-sm text-gray-600">
        View your layover bookings and mark paid activities completed to earn points.
      </p>

      {banner && (
        <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
          {banner}{' '}
          <Link to="/points" className="ml-1 underline">
            View points ledger
          </Link>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <p className="mt-6 text-sm text-gray-600">Loading your bookings...</p>
      ) : bookings.length === 0 ? (
        <div className="mt-6 rounded-lg border border-gray-200 p-4 text-sm text-gray-600">
          <p>You have no bookings yet.</p>
          <Link
            to="/layover"
            className="mt-3 inline-flex h-10 items-center justify-center rounded-lg bg-red-700 px-4 font-medium text-white"
          >
            Plan your layover
          </Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {bookings.map((b) => {
            const statusKey = String(b.status || '').toLowerCase()
            const isPaid = statusKey === 'paid'
            const isBusy = completingId === b.id

            return (
              <li key={b.id} className="rounded-lg border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-gray-900">{b.activityName}</h2>
                    {(b.inboundFlight || b.outboundFlight) && (
                      <p className="mt-0.5 text-xs text-gray-500">
                        Layover: {b.inboundFlight || '—'} → {b.outboundFlight || '—'}
                        {b.cabinClass ? ` (${b.cabinClass})` : ''}
                      </p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      STATUS_STYLE[statusKey] || 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    {STATUS_LABEL[statusKey] || b.status}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm font-medium text-gray-800">
                    AED {b.amountAed}
                  </span>

                  {isPaid && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleMarkCompleted(b.id)}
                      className="h-10 rounded-lg bg-red-700 px-4 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {isBusy ? 'Completing...' : 'Mark completed'}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="mt-6 flex gap-3">
        <Link
          to="/layover"
          className="flex h-11 flex-1 items-center justify-center rounded-lg bg-red-700 text-sm font-medium text-white"
        >
          Book another activity
        </Link>
        <Link
          to="/points"
          className="flex h-11 flex-1 items-center justify-center rounded-lg border border-gray-800 text-sm font-medium"
        >
          Points ledger
        </Link>
      </div>
    </main>
  )
}