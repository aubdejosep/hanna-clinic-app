UPDATE service_variations
SET active = 0
WHERE name IN (
  '15% Off First Full Grooming (Referral)',
  'Free Deworming (Referrer Reward)'
);

UPDATE service_variations
SET name = 'Free Nail Trim + Ear Cleaning (Referral)'
WHERE name = 'Free Nail Trim + Ear Cleaning w/ Paid Vet Service'
  AND service_id IN (SELECT id FROM services WHERE name = 'Refer a Fur-Parent: New Friend Perk');

UPDATE services
SET description = 'Referral-only perk for new paying clients presenting a valid HANNA-XXXX referral code: Free Nail Trim + Ear Cleaning w/ any paid vet or grooming visit (plus standard free 1st check-up).'
WHERE name = 'Refer a Fur-Parent: New Friend Perk' AND deleted_at IS NULL;

UPDATE services
SET description = 'Unlocked once a referred new client completes a paid visit: Free Nail Trim + Ear Cleaning. Every 3rd paying referral unlocks 1 Free Full Grooming (small-med; 50% off large).'
WHERE name = 'Refer a Fur-Parent: Referrer Reward' AND deleted_at IS NULL;
