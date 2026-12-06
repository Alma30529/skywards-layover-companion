# Skywards Layover Companion

A web app that helps Emirates passengers turn long Dubai layovers into personalised, bookable experiences while earning Skywards points.

> **Student prototype.** Uses mock data and Stripe test mode. Not affiliated with Emirates or Skywards. No real payments or points are processed.

## Live links
- Frontend: https://skywards-layover-companion.vercel.app
- Backend API: https://skywards-layover-companion-production-956954fb.up.railway.app (health check: `/health`)
- Repository: https://github.com/Alma30529/skywards-layover-companion

## Tech stack
- Frontend: React + Vite + Tailwind CSS (`frontend/`), deployed on Vercel
- Backend: Node.js + Express (`server/`), deployed on Railway
- Database: PostgreSQL (`db/`), hosted on Railway
- Integrations: Stripe (test mode), Google Maps Embed API

## Repo structure
- `frontend/` React app
- `server/` Express REST API
- `db/schema.sql` tables; `db/seed.sql` mock data (safe to re-run, it wipes and reseeds)

## Run the database locally
```bash
docker run --name skywards-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=skywards -p 5432:5432 -d postgres:16
docker exec -i skywards-db psql -U postgres -d skywards < db/schema.sql
docker exec -i skywards-db psql -U postgres -d skywards < db/seed.sql
```

## Run the backend locally
```bash
cd server
npm install
```
Create `server/.env` (never committed):
```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/skywards
OTP_SECRET=any-long-random-string
DEMO_MODE=true
STRIPE_SECRET_KEY=sk_test_your_key
STRIPE_WEBHOOK_SECRET=whsec_your_secret
PORT=4000
```
Then run `npm start`.

## Run the frontend locally
```bash
cd frontend
npm install
npm run dev
```
The frontend calls `http://localhost:4000` unless `VITE_API_URL` is set.

## Deployment
- Frontend: Vercel, root directory `frontend`, redeploys on every merge to `main`. Env var `VITE_API_URL` points to the backend.
- Backend: Railway, root directory `server`. Env vars: `DATABASE_URL`, `CORS_ORIGIN`, `OTP_SECRET`, `DEMO_MODE`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `FRONTEND_URL`, `JWT_SECRET` (the Vercel site, used for the Stripe success and cancel pages).
- Database: Railway Postgres, loaded from `db/schema.sql` and `db/seed.sql`.

## Demo logins (mock data only)
| Role | Email | Password |
|------|-------|----------|
| Admin | admin@skywards.test | Admin@12345 |
| Passenger | passenger.a@skywards.test | Passenger@123 |
| Passenger | passenger.b@skywards.test | Passenger@123 |
| Passenger | passenger.c@skywards.test | Passenger@123 |

Unlinked Skywards numbers for testing registration: EK 0000 0004 to EK 0000 0010.

## Demo booking references (PNRs)
On the "Plan your layover" screen the passenger types a PNR (6 letters or numbers) instead of picking flights. Each PNR gives the inbound flight, outbound flight and cabin class.

| PNR | Flights | Cabin | Result |
|-----|---------|-------|--------|
| K7P2QX | EK203 to EK150 | Economy | 3h 5m usable, full access |
| M3R8TW | EK607 to EK412 | Business | 4h usable, premium options first |
| B9D4LN | EK311 to EK570 | First | 11h usable, long layover |
| Z5H6JC | EK501 to EK232 | Economy | exactly 2h usable (boundary) |
| H2N7VD | EK311 to EK088 | Economy | 1h 20m usable, airport-only |
| T4C9WA | EK607 to EK070 | Economy | 30m usable, stay near your gate |

**Existing database (Railway or a local DB made before this change):** run `db/pnr.sql` once. It adds the `pnr_bookings` table and the rows above without wiping anything. Fresh databases get them from `schema.sql` and `seed.sql`.

## Mobile numbers
Each user has an optional `mobile_number`, stored with the country code and no spaces or dashes (for example `+923001234567`). Demo passengers A, B and C have `+923001111001`, `+923001111002` and `+923001111003`.

**Existing database (Railway or a local DB made before this change):** run `db/mobile.sql` once, for example `psql "$DATABASE_URL" -f db/mobile.sql`. It adds the column and the demo numbers without wiping anything. Fresh databases get them from `schema.sql` and `seed.sql`.

## Profile, points and password (Sprint 2)
| Screen | Route | Backend |
|--------|-------|---------|
| Profile (Skywards number, tier, points, name, email, mobile number) | `/profile` | `GET /auth/me` |
| Points ledger (balance, each entry, running balance) | `/points` | `GET /points/ledger` (passengers only) |
| Change password | `/change-password` | `POST /auth/change-password` (any logged-in user) |

New passengers must give a mobile number with the country code when they register (for example `+92 300 123 4567`). It is checked on the form and again on the server, and stored as `+923001234567`.

**Optional demo points:** run `db/demo-points.sql` after `schema.sql` and `seed.sql` to give Passenger A two completed bookings and points ledger lines (balance 1,345), so the Points screen has data before the booking flow awards real points. Skip it for a clean database.

## Stripe payments (test mode)
Checkout runs in Stripe test mode only, so no real money moves. Payment confirmation comes from a signed webhook:
- Endpoint: `POST /webhook` on the backend, subscribed to the `checkout.session.completed` event.
- The server verifies the signature with `STRIPE_WEBHOOK_SECRET`, then marks the matching pending booking as paid and saves the payment reference and the last 4 digits of the card. Returning from Stripe alone does not mark a booking paid.
- Env vars `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` live only in Railway and in each developer's local `server/.env`. Never commit them and never put them on Vercel.
- Test card: `4242 4242 4242 4242`, any future expiry date, any CVC.
- Local testing: run `stripe listen --forward-to localhost:4000/webhook` with the Stripe CLI and use the signing secret it prints as `STRIPE_WEBHOOK_SECRET`.

## Checkout and admin bookings
**Existing database (Railway or a local DB made before this change):** run `db/checkout.sql` once. One Stripe session now pays for a whole itinerary (one booking row per activity), so `bookings.stripe_session_id` and `stripe_payment_ref` can no longer be `UNIQUE`. Fresh databases get this from `schema.sql`.

Passenger flow: `/itinerary` "Proceed to book" -> `/checkout` (review, total calculated by the server, tier badge) -> Stripe-hosted page -> `/booking/confirmation` (waits for the webhook before saying "confirmed").
- `POST /checkout/preview` and `POST /checkout/session` take only `{ pnr, activityIds }`. Prices, times and the total come from the database, never from the browser.
- The session creates one `pending` booking per activity and saves `session.id` in `bookings.stripe_session_id`. The webhook then marks them `paid`.
- `GET /checkout/confirmation?session_id=...` returns the passenger's own booking summary (404 for anyone else's).
- Admin: `GET /admin/bookings?search=&status=&tier=&category=` (admin only, read-only, shows paid and completed bookings). Search matches passenger name, email, Skywards number, activity name, flight number, booking `#id` and the last 4 card digits. Filters: status, tier, activity category.

## Hotels and taxis
Hotels and airport taxis are rows in the `activities` table with the categories `hotel` and `taxi` (activity ids 25 to 32), shown on their own pages, not in the sightseeing itinerary. Airside transit rooms are available from 60 usable minutes, everything landside needs 120+.

**Existing database (Railway or a local DB made before this change):** run `db/transport-stay.sql` once. It widens the category check and inserts the 5 hotel and 3 taxi rows. Do not run it twice, because the inserts are not repeatable. Fresh databases get the same result from `schema.sql` and `seed.sql`.

## Branch rules
- Never push directly to `main`.
- Create a branch named `feature/<short-name>` (e.g. `feature/auth`).
- Open a pull request into `main` and merge it once reviewed.

## Team
Alma Mashhood, Anushay Sohail, Fatima Rizwan Lakhani, Nabiha Hasan, Samiah Saud
