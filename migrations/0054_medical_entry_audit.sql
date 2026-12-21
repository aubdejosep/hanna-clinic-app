-- Separate audit trail for Medical Record entry value changes (Date, Title, Description, Vaccines, Medicines, Treatment Plan).
-- Records exact old_value -> new_value, who changed it, and when.

CREATE TABLE medical_entry_audit (
  id          INTEGER PRIMARY KEY,
  entry_id    INTEGER NOT NULL REFERENCES medical_entries (id),
  pet_id      INTEGER REFERENCES pets (id),
  record_id   INTEGER REFERENCES medical_records (id),
  field       TEXT NOT NULL,
  old_value   TEXT,
  new_value   TEXT,
  changed_by  TEXT NOT NULL,
  changed_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_med_entry_audit_entry ON medical_entry_audit (entry_id, changed_at DESC, id DESC);
