import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getConfirmation } from '../api/checkout'
import { loadLayover, saveLayover } from '../layover/layoverStorage'
import TierBadge from '../components/TierBadge'

const POLL_MS = 2000
const MAX_TRIES = 15 // about 30 seconds

// Stripe sends the passenger here after paying. Coming back from Stripe is not proof of payment, so the
// page asks the server and only shows "confirmed" once the webhook has marked the booking paid (FR4.1).
export default function BookingConfirmation() {
  const [params] = useSearchParams()
  const sessionId = params.get('session_id')
  const [state, setState] = useState({ phase: 'checking', data: null, error: '' })
  const [round, setRound] = useState(0) // bumped by "Check again"

  useEffect(() => {
    if (!sessionId) return
    let cancelled = false
    let timer
    let tries = 0

    async function check() {
      const r = await getConfirmation(sessionId)
      if (cancelled) return
      tries += 1
      if (r.ok && r.data.status === 'paid') {
        // the itinerary is now booked: empty it so another round (FR4.2) starts clean
        saveLayover({ ...(loadLayover() || {}), itineraryIds: [] })
        setState({ phase: 'paid', data: r.data, error: '' })
        return
      }
      if (!r.ok && r.status !== 0) {
        setState({ phase: 'error', data: null, error: r.data.error })
        return
      }
      if (tries >= MAX_TRIES) {
        setState({ phase: 'slow', data: r.ok ? r.data : null, error: '' })
        return
      }
      setState({ phase: 'checking', data: r.ok ? r.data : null, error: '' })
      timer = setTimeout(check, POLL_MS)
    }
    check()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [sessionId, round])

  if (!sessionId) {
    return (
      <main className="mx-auto min-h-screen max-w-md bg-stone-50 p-6">
        <h1 className="text-2xl font-bold">No booking to show</h1>
        <Link to="/passenger" className="mt-4 inline-flex min-h-11 items-center font-semibold text-red-700 underline">
          Back to home
        </Link>
      </main>
    )
  }

  const { phase, data, error } = state

  return (
    <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-5 py-6 text-stone-900">
      {phase === 'checking' && (
        <section aria-live="polite" className="rounded-md border border-sky-600 bg-sky-50 p-4 text-sky-950">
          <h1 className="text-xl font-bold">Confirming your payment…</h1>
          <p className="mt-1 text-sm">This usually takes a few seconds. Please keep this page open.</p>
        </section>
      )}

      {phase === 'slow' && (
        <section role="status" className="rounded-md border border-amber-600 bg-amber-50 p-4 text-amber-950">
          <h1 className="text-xl font-bold">Still waiting for confirmation</h1>
          <p className="mt-1 text-sm">
            We have not heard back from the payment provider yet. Your booking will show as confirmed as soon as we do.
            You will not be charged twice.
          </p>
          <button
            type="button"
            onClick={() => {
              setState({ phase: 'checking', data, error: '' })
              setRound((n) => n + 1)
            }}
            className="mt-3 min-h-11 rounded-md border border-amber-700 px-4 font-semibold"
          >
            Check again
          </button>
        </section>
      )}

      {phase === 'error' && (
        <div role="alert" className="rounded-md border border-red-700 bg-red-50 p-4 text-red-900">
          <h1 className="text-xl font-bold">We could not load this booking</h1>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      )}

      {phase === 'paid' && (
        <section aria-live="polite" className="rounded-md border border-emerald-600 bg-emerald-50 p-4 text-emerald-950">
          <h1 className="text-2xl font-bold">Booking confirmed</h1>
          <p className="mt-1 text-sm">Thank you, {data.passengerName}. Your payment was received.</p>
        </section>
      )}

      {data && (
        <section className="mt-4 rounded-md border border-stone-300 bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{data.passengerName}</p>
              <p className="text-sm text-stone-600">{data.skywardsNumber}</p>
            </div>
            <TierBadge tier={data.tier} />
          </div>

          <ul className="mt-3 divide-y divide-stone-200">
            {data.bookings.map((b) => (
              <li key={b.id} className="flex items-start justify-between gap-3 py-2">
                <div>
                  <p className="font-medium">{b.activityName}</p>
                  <p className="text-xs capitalize text-stone-600">
                    {b.category} · {b.status === 'pending' ? 'awaiting payment confirmation' : b.status}
                  </p>
                </div>
                <p className="whitespace-nowrap font-medium">{b.amountAed === 0 ? 'Free' : `AED ${b.amountAed}`}</p>
              </li>
            ))}
          </ul>

          <dl className="mt-3 space-y-1 border-t border-stone-300 pt-3 text-sm">
            <div className="flex justify-between text-base font-bold">
              <dt>Total</dt>
              <dd>AED {data.totalAed}</dd>
            </div>
            {data.cardLast4 && (
              <div className="flex justify-between">
                <dt className="text-stone-600">Card</dt>
                <dd>ending {data.cardLast4}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-stone-600">Flights</dt>
              <dd>
                {data.route} · {data.cabinClass}
              </dd>
            </div>
          </dl>

          <p className="mt-3 rounded border border-dashed p-3 text-center font-medium">
            Be back at gate by {data.backAtGate}
          </p>
          <p className="mt-2 text-xs text-stone-600">
            Skywards points are added after you check in to an activity, not at booking.
          </p>
        </section>
      )}

      {phase === 'paid' && (
        <div className="mt-4 space-y-2">
          <Link
            to="/itinerary"
            className="flex min-h-12 w-full items-center justify-center rounded-md bg-red-700 px-4 font-semibold text-white"
          >
            Add another activity
          </Link>
          <Link
            to="/passenger"
            className="flex min-h-11 w-full items-center justify-center rounded-md border border-stone-400 px-4 font-semibold"
          >
            Back to home
          </Link>
        </div>
      )}
    </main>
  )
}
