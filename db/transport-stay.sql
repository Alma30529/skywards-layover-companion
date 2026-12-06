-- Adds two activity categories (hotel, taxi) and mock rows for them.
-- Run ONCE on an existing database (the category change is repeatable, the inserts are not).
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_category_check;
ALTER TABLE activities ADD CONSTRAINT activities_category_check
  CHECK (category IN ('culture','food','shopping','relaxation','hotel','taxi'));

INSERT INTO activities (name, description, category, price_aed, duration_min, travel_min_one_way, zone, is_premium, latitude, longitude) VALUES
  ('Airside Transit Room (4 hours)', 'Private room with a bed and shower inside the terminal, no immigration needed.', 'hotel', 350, 240, 0, 'airside', FALSE, 25.2532, 55.3657),
  ('Airside Transit Room (6 hours)', 'Longer stay in a private terminal room with shower and breakfast.', 'hotel', 480, 360, 0, 'airside', FALSE, 25.2532, 55.3657),
  ('Garhoud Airport Hotel Day Room', 'Day-use room at a hotel a few minutes from the terminals, with breakfast.', 'hotel', 280, 240, 15, 'landside', FALSE, 25.2465, 55.3500),
  ('Downtown Dubai Hotel Day Room', 'Day-use room near the Dubai Mall with pool access.', 'hotel', 420, 300, 30, 'landside', FALSE, 25.1950, 55.2790),
  ('Palm Jumeirah Resort Suite', 'Premium resort suite with beach and spa access for the day.', 'hotel', 900, 360, 45, 'landside', TRUE, 25.1124, 55.1390);

INSERT INTO activities (name, description, category, price_aed, duration_min, travel_min_one_way, zone, is_premium, latitude, longitude) VALUES
  ('Standard Taxi (Round Trip)', 'Metered airport taxi to your destination and back, up to 4 passengers.', 'taxi', 120, 60, 30, 'landside', FALSE, 25.2532, 55.3657),
  ('Premium Sedan (Round Trip)', 'Chauffeur-driven sedan with water and Wi-Fi, to your destination and back.', 'taxi', 260, 60, 30, 'landside', TRUE, 25.2532, 55.3657),
  ('Family Van (Round Trip)', 'Seven-seat van with space for luggage and car seats, to your destination and back.', 'taxi', 200, 60, 30, 'landside', FALSE, 25.2532, 55.3657);
