-- Adds the mobile number (stored with country code, e.g. +923001234567)
ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_number TEXT;

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_mobile_format;
ALTER TABLE users ADD CONSTRAINT users_mobile_format
  CHECK (mobile_number IS NULL OR mobile_number ~ '^\+[1-9][0-9]{7,14}$');

UPDATE users SET mobile_number = '+923001111001' WHERE email = 'passenger.a@skywards.test';
UPDATE users SET mobile_number = '+923001111002' WHERE email = 'passenger.b@skywards.test';
UPDATE users SET mobile_number = '+923001111003' WHERE email = 'passenger.c@skywards.test';
