PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL CHECK(length(full_name) BETWEEN 2 AND 80),
  username TEXT COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin','reviewer')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK(must_change_password IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  phone TEXT,
  avatar_path TEXT,
  city TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK(preferred_language IN ('en','bn')),
  private_mode INTEGER NOT NULL DEFAULT 1 CHECK(private_mode IN (0,1)),
  safety_notifications INTEGER NOT NULL DEFAULT 1 CHECK(safety_notifications IN (0,1)),
  emergency_preferences_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- owner_user_id is private account ownership. Public/reviewer responses never expose it.
-- When is_anonymous=1, reviewer APIs suppress the reporter's identity.
CREATE TABLE IF NOT EXISTS incident_reports (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  is_anonymous INTEGER NOT NULL DEFAULT 1 CHECK(is_anonymous IN (0,1)),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  occurred_at TEXT,
  area_label TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','under_review','verified','closed','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS report_media (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES incident_reports(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS trusted_contacts (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_name TEXT NOT NULL,
  contact_method TEXT NOT NULL,
  relationship_label TEXT,
  verified_at TEXT,
  consent_status TEXT NOT NULL DEFAULT 'pending' CHECK(consent_status IN ('pending','accepted','declined')),
  invite_token_hash TEXT,
  invite_expires_at TEXT,
  invitation_accepted_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS journey_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  trusted_contact_id TEXT REFERENCES trusted_contacts(id) ON DELETE SET NULL,
  origin_label TEXT,
  destination_label TEXT NOT NULL,
  expected_arrival_at TEXT NOT NULL,
  checkin_interval_minutes INTEGER NOT NULL DEFAULT 20 CHECK(checkin_interval_minutes BETWEEN 5 AND 240),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('planned','active','completed','cancelled','needs_attention')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS journey_checkins (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES journey_sessions(id) ON DELETE CASCADE,
  checked_in_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note TEXT
);

CREATE TABLE IF NOT EXISTS emergency_alerts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  journey_id TEXT REFERENCES journey_sessions(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL,
  message TEXT,
  delivery_status TEXT NOT NULL DEFAULT 'queued' CHECK(delivery_status IN ('queued','sent','failed','cancelled')),
  delivery_channel TEXT NOT NULL DEFAULT 'in_app',
  resolved_at TEXT,
  event_status TEXT NOT NULL DEFAULT 'resolved' CHECK(event_status IN ('active','resolved','cancelled')),
  note TEXT,
  location_included INTEGER NOT NULL DEFAULT 0 CHECK(location_included IN (0,1)),
  location_accuracy_meters REAL,
  updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS emergency_alert_recipients (
  id TEXT PRIMARY KEY,
  alert_id TEXT NOT NULL REFERENCES emergency_alerts(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES trusted_contacts(id) ON DELETE SET NULL,
  contact_name_snapshot TEXT NOT NULL,
  contact_method_snapshot TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('whatsapp','email')),
  share_status TEXT NOT NULL DEFAULT 'prepared' CHECK(share_status IN ('prepared','opened')),
  opened_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(alert_id, contact_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'system',
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_reviews (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES incident_reports(id) ON DELETE CASCADE,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created ON incident_reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_area_created ON incident_reports(area_label, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contacts_owner_created ON trusted_contacts(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_journeys_user_status ON journey_sessions(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_user_created ON activity_logs(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_emergency_recipients_alert ON emergency_alert_recipients(alert_id, created_at);


-- Phase 7: administrative audit trail. Sensitive payloads are never stored here.
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_actor ON admin_audit_logs(actor_user_id, created_at DESC);
