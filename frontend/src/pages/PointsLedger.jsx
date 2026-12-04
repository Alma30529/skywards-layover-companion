import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchLedger } from '../api/profile'
import { NETWORK_MESSAGE } from '../api/auth'
import { formatDate, formatPoints, formatSigned } from '../profile/format'

// US-12 / FR4.4: current balance plus every points entry with its running balance.
export default function PointsLedger() {
  const [ledger, setLedger] = useState(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    fetchLedger().then((r) => {
      if (cancelled) return
      if (r.ok) {
        setError('')
        setLedger(r.data)
      } else {
        setError(r.status === 0 ? NETWORK_MESSAGE : r.data.message || 'Could not load your points.')
      }
    })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  function retry() {
    setError('')
    setLedger(null)
    setReloadKey((k) => k + 1)
  }

  return (
    <main className="mx-auto min-h-screen max-w-sm bg-white p-6">
      <Link to="/profile" className="inline-flex min-h-11 items-center text-sm font-medium underline">
        ← Back to profile
      </Link>
      <h1 className="text-2xl font-bold">Points</h1>

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-gray-800 p-4">
          <p className="font-medium text-red-700">⚠ {error}</p>
          <button onClick={retry} className="mt-2 min-h-11 font-medium underline">Try again</button>
        </div>
      )}

      {!ledger && !error && <p className="mt-4 text-gray-600">Loading your points…</p>}

      {ledger && (
        <>
          <section aria-label="Current balance" className="mt-4 rounded-lg border border-gray-800 bg-gray-100 p-4 text-center">
            <p className="text-sm text-gray-600">Current balance</p>
            <p className="text-3xl font-bold">{formatPoints(ledger.balance)} pts</p>
          </section>

          <h2 className="mt-6 text-sm font-medium text-gray-600">Ledger</h2>

          {ledger.entries.length === 0 ? (
            <p className="mt-2 rounded-lg border border-dashed border-gray-400 p-4 text-sm text-gray-600">
              No points earned yet. Points are added after you complete an activity.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-gray-300 rounded-lg border border-gray-400">
              {ledger.entries.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 px-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{e.activityName}</p>
                    <p className="text-xs text-gray-600">{formatDate(e.date)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-bold text-green-800">{formatSigned(e.points)}</p>
                    <p className="text-xs text-gray-600">Balance {formatPoints(e.balanceAfter)}</p>
                  </div>
                </li>
              ))}
              <li className="flex items-center justify-between gap-3 px-3 py-3 text-sm text-gray-600">
                <span>Starting balance (mock)</span>
                <span className="font-medium">{formatPoints(ledger.openingBalance)}</span>
              </li>
            </ul>
          )}
        </>
      )}
    </main>
  )
}
