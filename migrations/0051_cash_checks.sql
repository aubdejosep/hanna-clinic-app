-- Separate Check Payments (Purchase Order Payments) on Finances ▸ Ledger (owners and admins).
-- Lives on the Date Released (day), with a separate Check Date (check_date) for post-dated checks.
-- Excluded from daily Cash On Hand / Net Income calculations; shown as its own metric in Overview ▸ Ledger.
CREATE TABLE cash_checks (
  id           INTEGER PRIMARY KEY,
  branch_id    INTEGER NOT NULL DEFAULT 1,
  day          TEXT NOT NULL,
  check_date   TEXT,
  check_no     TEXT,
  payee        TEXT,
  particulars  TEXT,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  photo_key    TEXT,
  photo_type   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by   TEXT,
  updated_at   TEXT,
  updated_by   TEXT,
  deleted_at   TEXT,
  deleted_by   TEXT
);
CREATE INDEX idx_cash_checks_day ON cash_checks (branch_id, day);
CREATE INDEX idx_cash_checks_no  ON cash_checks (branch_id, check_no);
