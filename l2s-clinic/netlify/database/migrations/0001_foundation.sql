-- L2SLiberia Digital Mental Health Network
-- Phase 1: Foundation schema
-- Applied automatically by Netlify Database before each deploy is published.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Roles and permissions (configurable by the Super Administrator)
-- ---------------------------------------------------------------------------
CREATE TABLE roles (
  key            TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  is_staff       BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE permissions (
  key            TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  category       TEXT NOT NULL,
  phase          INTEGER NOT NULL DEFAULT 1,
  sort_order     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE role_permissions (
  role_key       TEXT NOT NULL REFERENCES roles(key) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  granted_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_key, permission_key)
);

-- ---------------------------------------------------------------------------
-- Users (anyone who signs in: staff and patients)
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_key           TEXT NOT NULL REFERENCES roles(key),
  full_name          TEXT NOT NULL,
  phone              TEXT UNIQUE,              -- E.164, e.g. +231770000000
  email              TEXT UNIQUE,              -- stored lower-case
  password_hash      TEXT NOT NULL,
  phone_verified_at  TIMESTAMPTZ,
  status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivated')),
  mfa_secret         TEXT,                     -- TOTP secret (base32); staff only
  mfa_enabled        BOOLEAN NOT NULL DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  job_title          TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by         UUID REFERENCES users(id),
  last_login_at      TIMESTAMPTZ,
  CONSTRAINT users_contact_required CHECK (phone IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX users_role_idx ON users(role_key);

CREATE TABLE sessions (
  token_hash   TEXT PRIMARY KEY,             -- sha256 of the cookie token
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_passed   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL,
  ip           TEXT,
  user_agent   TEXT
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE otp_codes (
  id           BIGSERIAL PRIMARY KEY,
  phone        TEXT NOT NULL,
  purpose      TEXT NOT NULL CHECK (purpose IN ('verify_phone', 'reset_password')),
  code_hash    TEXT NOT NULL,
  attempts     INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ
);
CREATE INDEX otp_codes_phone_idx ON otp_codes(phone, purpose, created_at DESC);

CREATE TABLE rate_limits (
  bucket       TEXT NOT NULL,                -- e.g. 'login:+2317...' or 'sms:+2317...'
  window_start TIMESTAMPTZ NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- Geography
-- ---------------------------------------------------------------------------
CREATE TABLE counties (
  id    SMALLSERIAL PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
);

-- ---------------------------------------------------------------------------
-- Patients (one table for digital and physical clinic)
-- ---------------------------------------------------------------------------
CREATE SEQUENCE patient_number_seq START 1;

CREATE TABLE patients (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_number        TEXT NOT NULL UNIQUE,
  user_id               UUID UNIQUE REFERENCES users(id),   -- NULL for walk-ins without a login
  first_name            TEXT NOT NULL,
  last_name             TEXT NOT NULL,
  preferred_name        TEXT,
  date_of_birth         DATE NOT NULL,
  sex                   TEXT NOT NULL CHECK (sex IN ('female', 'male', 'intersex', 'prefer_not_to_say')),
  phone                 TEXT,
  email                 TEXT,
  country               TEXT NOT NULL DEFAULT 'Liberia',
  county_id             SMALLINT REFERENCES counties(id),
  district              TEXT,
  community             TEXT,
  preferred_language    TEXT NOT NULL DEFAULT 'English',
  preferred_contact     TEXT NOT NULL DEFAULT 'phone' CHECK (preferred_contact IN ('phone', 'sms', 'whatsapp', 'email')),
  safe_to_leave_message BOOLEAN NOT NULL DEFAULT FALSE,
  registration_channel  TEXT NOT NULL CHECK (registration_channel IN ('digital', 'walk_in', 'mobile_clinic', 'hotline')),
  is_confidential       BOOLEAN NOT NULL DEFAULT FALSE,
  status                TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'deceased')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by            UUID REFERENCES users(id),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by            UUID REFERENCES users(id)
);
CREATE INDEX patients_name_idx ON patients(lower(last_name), lower(first_name));
CREATE INDEX patients_phone_idx ON patients(phone);
CREATE INDEX patients_created_idx ON patients(created_at);
CREATE INDEX patients_county_idx ON patients(county_id);

CREATE TABLE emergency_contacts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id   UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  full_name    TEXT NOT NULL,
  relationship TEXT NOT NULL,
  phone        TEXT NOT NULL,
  is_guardian  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX emergency_contacts_patient_idx ON emergency_contacts(patient_id);

CREATE TABLE consent_records (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id    UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  consent_type  TEXT NOT NULL CHECK (consent_type IN ('privacy_policy', 'informed_consent_care', 'digital_care', 'sms_contact')),
  version       TEXT NOT NULL,
  accepted      BOOLEAN NOT NULL,
  method        TEXT NOT NULL CHECK (method IN ('online_self', 'in_person_verbal', 'in_person_signed', 'guardian')),
  recorded_by   UUID REFERENCES users(id),
  recorded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX consent_records_patient_idx ON consent_records(patient_id);

-- ---------------------------------------------------------------------------
-- Audit trail (append-only)
-- ---------------------------------------------------------------------------
CREATE TABLE audit_log (
  id            BIGSERIAL PRIMARY KEY,
  at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_user_id UUID REFERENCES users(id),
  actor_role    TEXT,
  action        TEXT NOT NULL,          -- e.g. patient.view, patient.update, auth.login
  entity_type   TEXT,
  entity_id     TEXT,
  patient_id    UUID REFERENCES patients(id),
  ip            TEXT,
  details       JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX audit_log_at_idx ON audit_log(at DESC);
CREATE INDEX audit_log_patient_idx ON audit_log(patient_id, at DESC);
CREATE INDEX audit_log_actor_idx ON audit_log(actor_user_id, at DESC);

-- The audit log can be added to but never changed or deleted.
CREATE FUNCTION audit_log_block_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_block_change();
