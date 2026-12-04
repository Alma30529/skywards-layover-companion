-- Run once on an existing database (Railway, or a local DB made before this change).
-- Fresh databases get the same result from schema.sql.
--
-- One Stripe Checkout session pays for a whole itinerary (FR4.1): it has one session id and one
-- payment reference, but one booking row per activity. The webhook writes both values onto every
-- row of the session, so neither column can be UNIQUE. The webhook looks bookings up by
-- stripe_session_id, so that column gets a plain index instead.
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_stripe_session_id_key;
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_stripe_payment_ref_key;
CREATE INDEX IF NOT EXISTS bookings_stripe_session_id_idx ON bookings (stripe_session_id);
