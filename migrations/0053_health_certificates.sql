-- Certificates ▸ Health Certificate: Veterinary Health Certificates (travel / fit-to-travel)
-- Stores owner, pet, vaccination/deworming/tick-flea rows, travel details, veterinarian credentials,
-- and drawn signature PNG data URL for instant PDF export.

CREATE TABLE health_certificates (
  id                  INTEGER PRIMARY KEY,
  branch_id           INTEGER NOT NULL DEFAULT 1,
  cert_no             TEXT NOT NULL,
  issue_date          TEXT NOT NULL,
  valid_until         TEXT NOT NULL,
  owner_id            INTEGER REFERENCES owners (id),
  owner_name          TEXT NOT NULL,
  owner_contact       TEXT NOT NULL,
  owner_email         TEXT,
  owner_address       TEXT NOT NULL,
  owner_tin           TEXT,
  owner_passport      TEXT,
  pet_id              INTEGER REFERENCES pets (id),
  pet_name            TEXT NOT NULL,
  pet_species         TEXT,
  pet_breed           TEXT,
  pet_color           TEXT,
  pet_gender          TEXT,
  pet_birthdate       TEXT,
  pet_microchip       TEXT,
  vaccinations_json   TEXT NOT NULL DEFAULT '[]',
  deworming_json      TEXT NOT NULL DEFAULT '[]',
  tick_flea_json      TEXT NOT NULL DEFAULT '[]',
  destination         TEXT NOT NULL,
  mode_of_travel      TEXT NOT NULL DEFAULT 'Air',
  carrier             TEXT,
  travel_date         TEXT NOT NULL,
  vet_staff_id        INTEGER REFERENCES staff (id),
  vet_name            TEXT NOT NULL,
  vet_license_no      TEXT NOT NULL,
  vet_license_expiry  TEXT,
  vet_ptr_no          TEXT,
  date_examined       TEXT NOT NULL,
  signature_data      TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  created_by          TEXT,
  updated_at          TEXT,
  updated_by          TEXT,
  deleted_at          TEXT,
  deleted_by          TEXT
);

CREATE INDEX idx_health_certs_date ON health_certificates (branch_id, issue_date DESC, id DESC);
CREATE INDEX idx_health_certs_pet ON health_certificates (pet_id);
CREATE INDEX idx_health_certs_owner ON health_certificates (owner_id);
