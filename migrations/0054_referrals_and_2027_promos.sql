-- January 2027 Growth System:
-- 1. Refer a Fur-Parent tracker + automated SMS code & referrer reward notifications
-- 2. Dedicated 2027 Promos & Rewards service items + variations (clean POS/receipt tracking)

CREATE TABLE IF NOT EXISTS referrals (
  id                     INTEGER PRIMARY KEY,
  code                   TEXT NOT NULL UNIQUE,
  referrer_owner_id      INTEGER REFERENCES owners (id),
  referrer_name          TEXT NOT NULL,
  referrer_phone         TEXT NOT NULL,
  referred_owner_id      INTEGER REFERENCES owners (id),
  referred_name          TEXT NOT NULL,
  referred_phone         TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'rewarded', 'cancelled')),
  milestone_num          INTEGER,
  reward_choice          TEXT,
  notes                  TEXT,
  referred_sms_id        TEXT,
  referred_sms_sent_at   TEXT,
  referred_sms_error     TEXT,
  referrer_sms_id        TEXT,
  referrer_sms_sent_at   TEXT,
  referrer_sms_error     TEXT,
  created_by             TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  completed_at           TEXT,
  rewarded_at            TEXT
);
CREATE INDEX IF NOT EXISTS idx_referrals_status ON referrals (status, created_at);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_phone ON referrals (referrer_phone);
CREATE INDEX IF NOT EXISTS idx_referrals_code ON referrals (code);

-- Seed dedicated category for clean promo/reward tracking on appointments & receipts
INSERT OR IGNORE INTO service_categories (name) VALUES ('2027 Promos & Rewards');

-- 1. FREE 2027 Wellness & Vaccine Booklet Review (featured online so clients can also pick it on /book)
INSERT INTO services (name, description, price_cents, category_id, active, featured_online)
SELECT
  '2027 Wellness & Vaccine Booklet Review (FREE w/ Paid Visit)',
  'Free 5-10 min preventive vet check & vaccine booklet audit for apparently healthy pets when paired with a paid Vaccine, Deworming, Tick/Flea Preventive, or Full Grooming in Jan 2027. Sick-pet consults & labs billed at regular rates.',
  0,
  (SELECT id FROM service_categories WHERE name = '2027 Promos & Rewards'),
  1,
  1
WHERE NOT EXISTS (SELECT 1 FROM services WHERE name = '2027 Wellness & Vaccine Booklet Review (FREE w/ Paid Visit)' AND deleted_at IS NULL);

-- 2. Refer a Fur-Parent — New Friend Perk
INSERT INTO services (name, description, price_cents, category_id, active, featured_online)
SELECT
  'Refer a Fur-Parent: New Friend Perk',
  'Referral-only perk for new paying clients presenting a valid HANNA-XXXX referral code (plus standard free 1st check-up).',
  0,
  (SELECT id FROM service_categories WHERE name = '2027 Promos & Rewards'),
  1,
  0
WHERE NOT EXISTS (SELECT 1 FROM services WHERE name = 'Refer a Fur-Parent: New Friend Perk' AND deleted_at IS NULL);

INSERT INTO service_variations (service_id, name, price_cents, sort, active)
SELECT s.id, v.name, 0, v.sort, 1
FROM services s
JOIN (
  SELECT '15% Off First Full Grooming (Referral)' AS name, 0 AS sort
  UNION ALL SELECT 'Free Nail Trim + Ear Cleaning w/ Paid Vet Service', 1
) v
WHERE s.name = 'Refer a Fur-Parent: New Friend Perk' AND s.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM service_variations sv WHERE sv.service_id = s.id AND sv.name = v.name);

-- 3. Refer a Fur-Parent — Referrer Reward
INSERT INTO services (name, description, price_cents, category_id, active, featured_online)
SELECT
  'Refer a Fur-Parent: Referrer Reward',
  'Unlocked once a referred new client completes a paid visit. Every 3rd paying referral unlocks 1 Free Full Grooming (small-med; 50% off large).',
  0,
  (SELECT id FROM service_categories WHERE name = '2027 Promos & Rewards'),
  1,
  0
WHERE NOT EXISTS (SELECT 1 FROM services WHERE name = 'Refer a Fur-Parent: Referrer Reward' AND deleted_at IS NULL);

INSERT INTO service_variations (service_id, name, price_cents, sort, active)
SELECT s.id, v.name, 0, v.sort, 1
FROM services s
JOIN (
  SELECT 'Free Deworming (Referrer Reward)' AS name, 0 AS sort
  UNION ALL SELECT 'Free Nail Trim + Ear Cleaning (Referrer Reward)', 1
  UNION ALL SELECT '3rd Referral Milestone: Free Full Grooming (Small-Med)', 2
  UNION ALL SELECT '3rd Referral Milestone: 50% Off Full Grooming (Large)', 3
) v
WHERE s.name = 'Refer a Fur-Parent: Referrer Reward' AND s.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM service_variations sv WHERE sv.service_id = s.id AND sv.name = v.name);

-- 4. 2027 Paw-Pass Stamp Card Rewards
INSERT INTO services (name, description, price_cents, category_id, active, featured_online)
SELECT
  '2027 Paw-Pass Stamp Card Reward',
  'Starbucks-style 8-stamp loyalty card rewards (Stamp #4 midway perk & Stamp #8 grand reward).',
  0,
  (SELECT id FROM service_categories WHERE name = '2027 Promos & Rewards'),
  1,
  0
WHERE NOT EXISTS (SELECT 1 FROM services WHERE name = '2027 Paw-Pass Stamp Card Reward' AND deleted_at IS NULL);

INSERT INTO service_variations (service_id, name, price_cents, sort, active)
SELECT s.id, v.name, 0, v.sort, 1
FROM services s
JOIN (
  SELECT 'Stamp #4 Perk: Free Nail Trim + Ear Cleaning' AS name, 0 AS sort
  UNION ALL SELECT 'Stamp #4 Perk: Free Deworming', 1
  UNION ALL SELECT 'Stamp #8 Reward: Free Full Grooming (Small-Med)', 2
  UNION ALL SELECT 'Stamp #8 Reward: 50% Off Full Grooming / Vet Package', 3
) v
WHERE s.name = '2027 Paw-Pass Stamp Card Reward' AND s.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM service_variations sv WHERE sv.service_id = s.id AND sv.name = v.name);

-- 5. 2027 Booklet Review 30-Day Follow-Up Voucher
INSERT INTO services (name, description, price_cents, category_id, active, featured_online)
SELECT
  '2027 Booklet Review Follow-Up Voucher (20% Off)',
  '20% off Dental Prophylaxis or Spay/Neuter scheduled within 30 days of a January 2027 Wellness & Vaccine Booklet Review.',
  0,
  (SELECT id FROM service_categories WHERE name = '2027 Promos & Rewards'),
  1,
  0
WHERE NOT EXISTS (SELECT 1 FROM services WHERE name = '2027 Booklet Review Follow-Up Voucher (20% Off)' AND deleted_at IS NULL);

INSERT INTO service_variations (service_id, name, price_cents, sort, active)
SELECT s.id, v.name, 0, v.sort, 1
FROM services s
JOIN (
  SELECT '20% Off Dental Prophylaxis (30-Day Voucher)' AS name, 0 AS sort
  UNION ALL SELECT '20% Off Spay / Neuter (30-Day Voucher)', 1
) v
WHERE s.name = '2027 Booklet Review Follow-Up Voucher (20% Off)' AND s.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM service_variations sv WHERE sv.service_id = s.id AND sv.name = v.name);
