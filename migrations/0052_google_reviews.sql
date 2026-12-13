-- Automatic Google Review SMS requests (2-3 hours after check-out, default Yes on every appointment).
-- Staff can flip Google Review SMS to No on any appointment for sensitive visits.
-- Editable wording & on/off switch live in Account ▸ Settings ▸ Messages (google_review template).

ALTER TABLE appointments ADD COLUMN review_request INTEGER NOT NULL DEFAULT 1;

INSERT OR IGNORE INTO message_templates (
  key, sms_enabled, email_enabled,
  sms_text, email_subject, email_intro,
  default_sms_text, default_email_subject, default_email_intro,
  fill_ins, sort
) VALUES (
  'google_review',
  1,
  0,
  'Hi {first_name}! Thanks for bringing {pets} to Hanna Pet Wellness. We''d love your honest feedback: https://g.page/r/CSu4bqD9i6eBEAE/review',
  'How was {pets}''s visit at Hanna Pet Wellness?',
  'Hi {first_name}! Thank you for trusting us with {pets}. If you have a moment, we''d truly appreciate your honest feedback on Google: https://g.page/r/CSu4bqD9i6eBEAE/review',
  'Hi {first_name}! Thanks for bringing {pets} to Hanna Pet Wellness. We''d love your honest feedback: https://g.page/r/CSu4bqD9i6eBEAE/review',
  'How was {pets}''s visit at Hanna Pet Wellness?',
  'Hi {first_name}! Thank you for trusting us with {pets}. If you have a moment, we''d truly appreciate your honest feedback on Google: https://g.page/r/CSu4bqD9i6eBEAE/review',
  '["first_name","pets"]',
  6
);
