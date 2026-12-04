-- Clinic Operations ▸ Campaigns (owners and admins): targeted SMS & email blasts with
-- fatigue guards, deceased-pet & lapsed-client safety checks, and last-touch attribution.
--
-- Also backfills marketing_consent = 1 for existing VetAssist (legacy) and in-clinic (staff, walk_in)
-- owners who signed the clinic intake consent form. Website bookers keep whatever they chose online.

UPDATE owners
SET marketing_consent = 1
WHERE source IN ('legacy', 'staff', 'walk_in')
  AND deleted_at IS NULL;

CREATE TABLE campaigns (
  id               INTEGER PRIMARY KEY,
  branch_id        INTEGER NOT NULL DEFAULT 1 REFERENCES branches (id),
  name             TEXT NOT NULL,
  template_key     TEXT,
  mode             TEXT NOT NULL DEFAULT 'blast' CHECK (mode IN ('blast', 'auto')),
  channel          TEXT NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms', 'email', 'both')),
  segment          TEXT NOT NULL,
  segment_params   TEXT NOT NULL DEFAULT '{}',
  fatigue_days     INTEGER NOT NULL DEFAULT 14,
  attribution_days INTEGER NOT NULL DEFAULT 14,
  sms_text         TEXT,
  email_subject    TEXT,
  email_intro      TEXT,
  status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'completed', 'failed')),
  target_count     INTEGER NOT NULL DEFAULT 0,
  sent_count       INTEGER NOT NULL DEFAULT 0,
  sms_sent         INTEGER NOT NULL DEFAULT 0,
  sms_failed       INTEGER NOT NULL DEFAULT 0,
  sms_credits      INTEGER NOT NULL DEFAULT 0,
  email_sent       INTEGER NOT NULL DEFAULT 0,
  email_failed     INTEGER NOT NULL DEFAULT 0,
  created_by       TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  launched_at      TEXT,
  completed_at     TEXT,
  deleted_at       TEXT,
  deleted_by       TEXT
);
CREATE INDEX idx_campaigns_created ON campaigns (deleted_at, created_at);

CREATE TABLE campaign_recipients (
  id                INTEGER PRIMARY KEY,
  campaign_id       INTEGER NOT NULL REFERENCES campaigns (id),
  owner_id          INTEGER REFERENCES owners (id),
  lead_key          TEXT,
  owner_name        TEXT NOT NULL,
  customer_no       TEXT,
  mobile            TEXT,
  email             TEXT,
  pet_names         TEXT,
  sms_status        TEXT NOT NULL DEFAULT 'skipped' CHECK (sms_status IN ('pending', 'sent', 'failed', 'skipped')),
  sms_provider_id   TEXT,
  sms_credits       INTEGER NOT NULL DEFAULT 0,
  sms_error         TEXT,
  email_status      TEXT NOT NULL DEFAULT 'skipped' CHECK (email_status IN ('pending', 'sent', 'failed', 'skipped')),
  email_provider_id TEXT,
  email_error       TEXT,
  sent_at           TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_campaign_recipients_campaign ON campaign_recipients (campaign_id);
CREATE INDEX idx_campaign_recipients_owner ON campaign_recipients (owner_id, sent_at);
CREATE INDEX idx_campaign_recipients_mobile ON campaign_recipients (mobile, sent_at);
