import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getCatalog, lookupPnr, NETWORK_MESSAGE } from '../api/layover'
import { loadLayover, saveLayover } from '../layover/layoverStorage'

const COPY = {
  hotel: {
    title: 'Book a layover hotel',
    subtitle: 'Book a transit room inside DXB or a day-use hotel room in Dubai for your layover.',
    empty: 'No hotel options are available right now.',
    cta: 'Continue to hotel checkout',
    path: '/hotels',
  },
  taxi: {
    title: 'Book an airport taxi',
    subtitle: 'Pre-book a round-trip airport taxi transfer between DXB and Dubai.',
    empty: 'No taxi options are available right now.',
    cta: 'Continue to taxi checkout',
    path: '/taxis',
  },
}

export default function AddonBookingPage({ category }) {
  const navigate = useNavigate()
  const copy = COPY[category]
  const saved = loadLayover()

  const [pnrInput, setPnrInput] = useState(saved?.pnr ?? '')
  const [pnr, setPnr] = useState(saved?.pnr ?? '')
  const [flightInfo, setFlightInfo] = useState(null)
  const [lookingUp, setLookingUp] = useState(false)

  const [items, setItems] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    getCatalog(category).then((r) => {
      if (cancelled) return
      if (r.ok) {
        setItems(r.data.items || [])
      } else {
        setError(r.status === 0 ? NETWORK_MESSAGE : r.data.error || 'Could not load options.')
      }
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [category])

  useEffect(() => {
    if (!pnr) return
    let cancelled = false
    lookupPnr(pnr).then((r) => {
      if (cancelled) return
      if (r.ok) {
        setFlightInfo(r.data)
      } else {
        setPnr('')
        setFlightInfo(null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [pnr])

  const layoverState = flightInfo?.state // 'full' | 'airside_only' | 'caution'

  const visible = useMemo(() => {
    if (!flightInfo) return []
    if (layoverState === 'full') return items
    if (layoverState === 'airside_only')
      return category === 'hotel' ? items.filter((i) => i.zone === 'airside') : []
    return []
  }, [items, flightInfo, layoverState, category])

  // Keep the selection valid: first allowed option, or none
  useEffect(() => {
    setSelectedId((cur) =>
      visible.some((i) => i.id === cur) ? cur : (visible[0]?.id ?? null)
    )
  }, [visible])

  function emptyMessage() {
    if (!pnr) return 'Enter your booking reference to see the options for your layover.'
    if (!flightInfo) return 'Checking your booking…'
    if (layoverState === 'caution')
      return category === 'hotel'
        ? 'Your layover is too short to book a hotel. Stay near your gate.'
        : 'Your layover is too short to book a taxi. Stay near your gate.'
    if (layoverState === 'airside_only' && category === 'taxi')
      return 'Airport taxis need 2 hours or more of free time. With your layover only airside options are available.'
    return copy.empty
  }

  async function handlePnrSubmit(e) {
    e.preventDefault()
    const clean = pnrInput.replace(/\s+/g, '').toUpperCase()
    if (!/^[A-Z0-9]{6}$/.test(clean)) {
      setError('Enter your 6-character booking reference (PNR).')
      return
    }
    setLookingUp(true)
    setError('')
    const r = await lookupPnr(clean)
    setLookingUp(false)
    if (!r.ok) {
      setError(r.status === 0 ? NETWORK_MESSAGE : r.data.error || 'Could not find that booking.')
      return
    }
    setPnr(r.data.pnr)
    setFlightInfo(r.data)
    saveLayover({
      ...(loadLayover() || {}),
      pnr: r.data.pnr,
      inboundId: r.data.inbound.id,
      outboundId: r.data.outbound.id,
      cabin: r.data.cabinClass,
    })
  }

  function handleProceed() {
    if (!pnr) {
      setError('Enter your booking reference (PNR) first.')
      return
    }
    if (!selectedId) {
      setError('Select an option first.')
      return
    }
    navigate('/checkout', {
      state: {
        pnr,
        activityIds: [selectedId],
        backTo: copy.path,
      },
    })
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-5 py-6 text-stone-900">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{copy.title}</h1>
        <Link to="/passenger" className="text-sm font-semibold text-red-700 underline">
          Home
        </Link>
      </div>
      <p className="mt-1 text-sm text-stone-600">{copy.subtitle}</p>

      {error && (
        <div role="alert" className="mt-4 rounded-md border border-red-700 bg-red-50 p-3 text-sm text-red-900">
          {error}
        </div>
      )}

      <section className="mt-5 rounded-md border border-stone-300 bg-white p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-600">Booking reference (PNR)</h2>
        {!pnr ? (
          <form onSubmit={handlePnrSubmit} className="mt-2 flex gap-2">
            <input
              type="text"
              maxLength={10}
              placeholder="e.g. K7P2QX"
              value={pnrInput}
              onChange={(e) => setPnrInput(e.target.value.toUpperCase())}
              className="min-h-11 flex-1 rounded-md border border-stone-400 px-3 uppercase tracking-widest"
            />
            <button
              type="submit"
              disabled={lookingUp || !pnrInput.trim()}
              className="min-h-11 rounded-md bg-red-700 px-4 text-sm font-semibold text-white disabled:bg-stone-300"
            >
              {lookingUp ? 'Checking…' : 'Verify'}
            </button>
          </form>
        ) : (
          <div className="mt-2 flex items-center justify-between">
            <div>
              <p className="font-semibold tracking-widest">{pnr}</p>
              {flightInfo && (
                <p className="text-xs text-stone-600">
                  {flightInfo.inbound.flight_no} → {flightInfo.outbound.flight_no} · Gate by {flightInfo.backAtGate}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setPnr('')
                setPnrInput('')
                setFlightInfo(null)
                setSelectedId(null)
                setError('')
              }}
              className="text-xs font-semibold text-red-700 underline"
            >
              Change
            </button>
          </div>
        )}
      </section>

      <section className="mt-5">
        <h2 className="text-lg font-semibold">Available options</h2>
        {loading ? (
          <p className="mt-3 text-sm text-stone-600">Loading options…</p>
        ) : visible.length === 0 ? (
          <p className="mt-3 rounded-md border border-stone-300 bg-white p-4 text-sm text-stone-600">
            {emptyMessage()}
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {visible.map((item) => {
              const checked = selectedId === item.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(item.id)
                      setError('')
                    }}
                    className={`w-full rounded-md border p-4 text-left transition ${
                      checked
                        ? 'border-red-700 bg-red-50 ring-1 ring-red-700'
                        : 'border-stone-300 bg-white hover:border-stone-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-stone-900">{item.name}</p>
                        <span className="mt-1 inline-block rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium capitalize text-stone-700">
                          {item.zone}
                        </span>
                      </div>
                      <p className="whitespace-nowrap font-bold text-stone-900">AED {item.price_aed}</p>
                    </div>
                    <p className="mt-2 text-sm text-stone-600">{item.description}</p>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <button
        type="button"
        onClick={handleProceed}
        disabled={!pnr || !selectedId}
        className="mt-6 min-h-12 w-full rounded-md bg-red-700 px-4 text-base font-semibold text-white disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
      >
        {copy.cta}
      </button>
    </main>
  )
}