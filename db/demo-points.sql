-- DEMO ONLY (optional). Gives Passenger A two completed bookings and ledger lines so the
-- Profile and Points screens have something to show before the booking flow awards real points.
-- Run after schema.sql and seed.sql. Safe to re-run: it does nothing if Passenger A already has ledger lines.
-- Skip it (or re-run seed.sql, which wipes everything) when you want a clean database.

--dont run this guys its for me to test the points screen
--anushay
DO $$
DECLARE
  uid  INTEGER;
  cid  INTEGER;
  b1   INTEGER;
  b2   INTEGER;
  base INTEGER;
BEGIN
  SELECT id INTO uid FROM users WHERE email = 'passenger.a@skywards.test';
  IF uid IS NULL OR EXISTS (SELECT 1 FROM points_ledger WHERE user_id = uid) THEN
    RETURN;
  END IF;

  INSERT INTO connections (user_id, inbound_flight_id, outbound_flight_id, cabin_class)
  VALUES (uid,
          (SELECT id FROM flights WHERE flight_no = 'EK203'),
          (SELECT id FROM flights WHERE flight_no = 'EK150'),
          'Economy')
  RETURNING id INTO cid;

  INSERT INTO bookings (user_id, connection_id, activity_id, amount_aed, status, completed_at)
  SELECT uid, cid, a.id, a.price_aed, 'completed', TIMESTAMP '2026-12-01 10:00'
    FROM activities a WHERE a.name = 'Old Dubai Souks Walk'
  RETURNING id INTO b1;

  INSERT INTO bookings (user_id, connection_id, activity_id, amount_aed, status, completed_at)
  SELECT uid, cid, a.id, a.price_aed, 'completed', TIMESTAMP '2026-12-02 11:00'
    FROM activities a WHERE a.name = 'Dubai Museum at Al Fahidi Fort'
  RETURNING id INTO b2;

  SELECT s.points_balance INTO base
    FROM skywards_records s JOIN users u ON u.skywards_number = s.skywards_number WHERE u.id = uid;

  -- flat points rule (FR4.3 / US-11): 100 points per completed booking
  INSERT INTO points_ledger (user_id, booking_id, points, balance_after, created_at)
  VALUES (uid, b1, 100, base + 100,       TIMESTAMP '2026-12-01 10:00'),
         (uid, b2, 100, base + 100 + 100, TIMESTAMP '2026-12-02 11:00');

  UPDATE skywards_records SET points_balance = base + 100 + 100
   WHERE skywards_number = (SELECT skywards_number FROM users WHERE id = uid);
END $$;
