import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { createCheckoutSession, previewCheckout } from '../api/checkout'
import { loadLayover } from '../layover/layoverStorage'
import { formatMinutes } from '../itinerary/itineraryLogic'
import { useAuth } from '../auth/useAuth'
import TierBadge from '../components/TierBadge'

export default function CheckoutPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const saved = loadLayover()

  const pnr = location.state?.pnr || saved?.pnr
  const activityIds = location.state?.activityIds ?? saved?.itineraryIds ?? []
  const backTo = location.state?.backTo || '/itinerary'
  const missing = !pnr || activityIds.length === 0

  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [paying, setPaying] = useState(false)

  useEffect(() => {
    if (missing) return
    let cancelled = false
    previewCheckout(pnr, activityIds).then((r) => {
      if (cancelled) return
      if (r.ok) setQuote(r.data)
      else setError(r.data.error)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function pay() {
    setPaying(true)
    setError('')
    const r = await createCheckoutSession(pnr, activityIds)
    if (!r.ok) {
      setPaying(false)
      setError(r.data.error)
      return
    }
    window.location.assign(r.data.url)
  }

  if (missing) {
    return (
      <main className="mx-auto min-h-screen max-w-md bg-stone-50 p-6">
        <h1 className="text-2xl font-bold">Nothing to book yet</h1>
        <p className="mt-2 text-stone-600">Select an activity, hotel, or taxi first.</p>
        <Link to="/passenger" className="mt-4 inline-flex min-h-11 items-center font-semibold text-red-700 underline">
          Back to home
        </Link>
      </main>
    )
  }

  const isAddon = (cat) => cat === 'hotel' || cat === 'taxi'

  return (
    <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-5 py-6 text-stone-900">
      <h1 className="text-2xl font-bold">Review and pay</h1>
      <div className="mt-2 flex items-center gap-2 text-sm text-stone-600">
        <span>{user.name}</span>
        <TierBadge tier={quote?.tier ?? user.tier} />
      </div>

      {params.get('cancelled') && !error && (
        <div role="status" className="mt-4 rounded-md border border-amber-600 bg-amber-50 p-3 text-amber-950">
          Payment was cancelled and you have not been charged. You can try again when you are ready.
        </div>
      )}
      {error && (
        <div role="alert" className="mt-4 rounded-md border border-red-700 bg-red-50 p-3 text-red-900">
          <p>{error}</p>
        </div>
      )}

      {!quote && !error && <p className="mt-6 text-stone-600">Working out your total…</p>}

      {quote && (
        <section className="mt-6 rounded-md border border-stone-300 bg-white p-4">
          <ul className="divide-y divide-stone-200">
            {quote.items.map((item) => (
              <li key={item.activityId} className="flex items-start justify-between gap-3 py-2">
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-xs capitalize text-stone-600">
                    {isAddon(item.category)
                      ? item.category === 'hotel'
                        ? 'Layover hotel stay'
                        : 'Airport taxi transfer'
                      : `${item.category} · ${formatMinutes(item.minutes)} with travel`}
                  </p>
                </div>
                <p className="whitespace-nowrap font-medium">
                  {item.priceAed === 0 ? 'Free' : `AED ${item.priceAed}`}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between border-t border-stone-300 pt-3 text-lg font-bold">
            <span>Total</span>
            <span>AED {quote.totalAed}</span>
          </div>
          <p className="mt-3 text-sm text-stone-700">Be back at your gate by {quote.backAtGate}.</p>
        </section>
      )}

      <button
        type="button"
        onClick={pay}
        disabled={!quote || paying}
        className="mt-6 min-h-12 w-full rounded-md bg-red-700 px-4 text-base font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-700 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
      >
        {paying ? 'Taking you to Stripe…' : 'Pay with Stripe'}
      </button>
      <button
        type="button"
        onClick={() => navigate(backTo)}
        className="mt-2 min-h-11 w-full rounded-md border border-stone-400 px-4 font-semibold"
      >
        Back
      </button>

      <p className="mt-4 text-xs text-stone-600">
        Student prototype in Stripe test mode. No real payment is taken. Test card: 4242 4242 4242 4242, any future
        date, any CVC.
      </p>
    </main>
  )
}