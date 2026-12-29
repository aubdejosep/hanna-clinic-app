-- Multiple follow-up check-ups per appointment (e.g. separate timelines for Deworming and Vaccine),
-- each with its own target date, days offset, notes/reason, and linked booked follow-up appointment.
CREATE TABLE appointment_follow_ups (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id        INTEGER NOT NULL REFERENCES appointments (id),
  days                  INTEGER NOT NULL,
  due_day               TEXT    NOT NULL,
  reason                TEXT,
  booked_appointment_id INTEGER REFERENCES appointments (id),
  created_by            TEXT,
  created_at            TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at            TEXT,
  deleted_at            TEXT,
  deleted_by            TEXT
);
CREATE INDEX idx_appt_follow_ups_appt ON appointment_follow_ups (appointment_id, deleted_at, due_day);
CREATE INDEX idx_appt_follow_ups_booked ON appointment_follow_ups (booked_appointment_id);

-- Backfill existing single follow-ups from appointments so existing visits keep their follow-up rows.
INSERT INTO appointment_follow_ups (appointment_id, days, due_day, reason, created_by, created_at)
SELECT
  a.id,
  a.follow_up_days,
  date(a.day, '+' || a.follow_up_days || ' days'),
  a.follow_up_reason,
  a.follow_up_by,
  COALESCE(a.updated_at, a.created_at)
FROM appointments a
WHERE a.follow_up_days IS NOT NULL
  AND a.deleted_at IS NULL;
