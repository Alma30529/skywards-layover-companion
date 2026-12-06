import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getAdminBookings } from '../api/admin'
import TierBadge from '../components/TierBadge'

const TIERS = ['Blue', 'Silver', 'Gold', 'Platinum']
const CATEGORIES = ['culture', 'food', 'shopping', 'relaxation', 'hotel', 'taxi']
const STATUS_STYLE = {
  paid: 'bg-sky-100 text-sky-900',
  completed: 'bg-emerald-100 text-emerald-900',
}
const EMPTY = { search: '', status: '', tier: '', category: '' }

const control =
  'block min-h-11 w-full rounded-md border border-stone-400 bg-white px-3 text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700'

const StatusPill = ({ status }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[status] ?? ''}`}>
    {status}
  </span>
)

// FR4.5 / US-13: a strictly read-only table. No button on this page changes any record (FR4.6).
export default function AdminBookings() {
  const [filters, setFilters] = useState(EMPTY)
  const [applied, setApplied] = useState(EMPTY) // filters actually sent; search waits for a pause in typing
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setApplied(filters), 300)
    return () => clearTimeout(t)
  }, [filters])

  useEffect(() => {
    let cancelled = false
    getAdminBookings(applied).then((r) => {
      if (cancelled) return
      if (r.ok) {
        setResult(r.data)
        setError('')
      } else {
        setError(r.data.error)
      }
    })
    return () => {
      cancelled = true
    }
  }, [applied])

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }))
  const filtered = Object.values(filters).some(Boolean)
  const bookings = result?.bookings ?? []

  return (
    <main className="mx-auto min-h-screen max-w-5xl bg-stone-50 px-4 py-6 text-stone-900">
      <Link to="/admin" className="inline-flex min-h-11 items-center text-sm font-semibold text-red-700 underline">
        Back to admin
      </Link>
      <h1 className="text-2xl font-bold">Bookings</h1>
      <p className="mt-1 text-sm text-stone-600">Read-only. Status is set by the system from payment and check-in.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="search" className="text-sm font-medium">Search</label>
          <input
            id="search"
            type="search"
            className={control}
            placeholder="Name, email, activity…"
            aria-describedby="search-help"
            value={filters.search}
            onChange={set('search')}
            maxLength={100}
          />
          <p id="search-help" className="mt-1 text-xs text-stone-600">
            Also matches Skywards number, flight number, booking # and the last 4 card digits.
          </p>
        </div>
        <div>
          <label htmlFor="status" className="text-sm font-medium">Status</label>
          <select id="status" className={control} value={filters.status} onChange={set('status')}>
            <option value="">All</option>
            <option value="paid">Paid</option>
            <option value="completed">Completed</option>
          </select>
        </div>
        <div>
          <label htmlFor="tier" className="text-sm font-medium">Tier</label>
          <select id="tier" className={control} value={filters.tier} onChange={set('tier')}>
            <option value="">All</option>
            {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="category" className="text-sm font-medium">Activity category</label>
          <select id="category" className={`${control} capitalize`} value={filters.category} onChange={set('category')}>
            <option value="">All</option>
            {CATEGORIES.map((c) => <option key={c} value={c} className="capitalize">{c}</option>)}
          </select>
        </div>
      </div>

      <div className="mt-3 flex min-h-11 items-center justify-between gap-3 text-sm" aria-live="polite">
        <p>
          {result ? `${result.count} booking${result.count === 1 ? '' : 's'}` : 'Loading…'}
          {result?.truncated && ' (showing the newest 500, narrow the filters to see others)'}
        </p>
        {filtered && (
          <button type="button" onClick={() => setFilters(EMPTY)} className="min-h-11 font-semibold text-red-700 underline">
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="mt-2 rounded-md border border-red-700 bg-red-50 p-3 text-red-900">{error}</div>
      )}

      {result && bookings.length === 0 && !error && (
        <p className="mt-2 rounded border border-dashed p-4 text-center">
          {filtered ? 'No bookings match these filters.' : 'No paid bookings yet.'}
        </p>
      )}

      {/* phones (360 px): one card per booking, so the page never scrolls sideways */}
      <ul className="mt-2 space-y-3 md:hidden">
        {bookings.map((b) => (
          <li key={b.id} className="rounded-md border border-stone-300 bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{b.passengerName}</p>
                <p className="text-xs text-stone-600">{b.skywardsNumber}</p>
              </div>
              <TierBadge tier={b.tier} />
            </div>
            <p className="mt-2 font-medium">{b.activityName}</p>
            <div className="mt-1 flex items-center justify-between text-sm">
              <span>AED {b.amountAed}</span>
              <StatusPill status={b.status} />
            </div>
            <p className="mt-1 text-xs text-stone-600">
              #{b.id} · {b.route} · {b.cabinClass} · card {b.cardLast4 ? `•••• ${b.cardLast4}` : 'n/a'}
            </p>
          </li>
        ))}
      </ul>

      {/* larger screens: the table */}
      {bookings.length > 0 && (
        <div className="mt-2 hidden overflow-x-auto rounded-md border border-stone-300 bg-white md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-stone-100 text-xs uppercase text-stone-600">
              <tr>
                {['#', 'Passenger', 'Skywards no.', 'Tier', 'Activity', 'Flights', 'Amount', 'Status', 'Card'].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td className="px-3 py-2">{b.id}</td>
                  <td className="px-3 py-2">
                    <p className="font-medium">{b.passengerName}</p>
                    <p className="text-xs text-stone-600">{b.email}</p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{b.skywardsNumber}</td>
                  <td className="px-3 py-2"><TierBadge tier={b.tier} /></td>
                  <td className="px-3 py-2">
                    {b.activityName}
                    <p className="text-xs capitalize text-stone-600">{b.category}</p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {b.route}
                    <p className="text-xs text-stone-600">{b.cabinClass}</p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">AED {b.amountAed}</td>
                  <td className="px-3 py-2"><StatusPill status={b.status} /></td>
                  <td className="whitespace-nowrap px-3 py-2">{b.cardLast4 ? `•••• ${b.cardLast4}` : 'n/a'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  )
}
