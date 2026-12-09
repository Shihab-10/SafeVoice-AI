import 'dotenv/config';
import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dbPath = resolve(projectRoot, process.env.DB_PATH || 'server/data/safevoice.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
db.pragma('synchronous = NORMAL');

const schemaPath = resolve(projectRoot, 'server/sqlite/schema.sql');
db.exec(readFileSync(schemaPath, 'utf8'));

// Forward-compatible, additive migrations for databases created by the earlier schema draft.
function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((item) => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('users', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'username', 'TEXT');
ensureColumn('users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('user_profiles', 'preferred_language', "TEXT NOT NULL DEFAULT 'en'");
ensureColumn('user_profiles', 'private_mode', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('user_profiles', 'safety_notifications', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('user_profiles', 'updated_at', 'TEXT');
ensureColumn('incident_reports', 'owner_user_id', 'TEXT REFERENCES users(id) ON DELETE SET NULL');
ensureColumn('incident_reports', 'updated_at', 'TEXT');
ensureColumn('incident_reports', 'user_category_hint', 'TEXT');
ensureColumn('incident_reports', 'predicted_category', 'TEXT');
ensureColumn('incident_reports', 'predicted_severity', 'TEXT');
ensureColumn('incident_reports', 'ai_confidence_band', 'TEXT');
ensureColumn('incident_reports', 'ai_explanation', 'TEXT');
ensureColumn('incident_reports', 'ai_model', 'TEXT');
ensureColumn('incident_reports', 'ai_status', "TEXT NOT NULL DEFAULT 'unavailable'");
ensureColumn('incident_reports', 'ai_needs_review', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('incident_reports', 'ai_review_status', "TEXT NOT NULL DEFAULT 'pending'");
ensureColumn('incident_reports', 'ai_review_reason', 'TEXT');
ensureColumn('incident_reports', 'ai_reviewed_category', 'TEXT');
ensureColumn('incident_reports', 'ai_reviewed_severity', 'TEXT');
ensureColumn('incident_reports', 'ai_review_note', 'TEXT');
ensureColumn('incident_reports', 'ai_reviewed_at', 'TEXT');
ensureColumn('incident_reports', 'ai_reviewer_user_id', 'TEXT REFERENCES users(id) ON DELETE SET NULL');
ensureColumn('incident_reports', 'description_hash', 'TEXT');
ensureColumn('incident_reports', 'duplicate_of_report_id', 'TEXT REFERENCES incident_reports(id) ON DELETE SET NULL');
ensureColumn('incident_reports', 'moderation_flag', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('incident_reports', 'moderation_reason', 'TEXT');
ensureColumn('incident_reports', 'ai_safety_summary', 'TEXT');
ensureColumn('incident_reports', 'ai_recommended_actions_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('incident_reports', 'ai_action_plan_status', "TEXT NOT NULL DEFAULT 'fallback'");
db.exec('CREATE INDEX IF NOT EXISTS idx_reports_ai_review ON incident_reports(ai_review_status, ai_needs_review, created_at DESC)');
db.exec('CREATE INDEX IF NOT EXISTS idx_reports_description_hash ON incident_reports(owner_user_id, description_hash, created_at DESC)');
ensureColumn('report_media', 'original_name', "TEXT NOT NULL DEFAULT 'attachment'");
ensureColumn('report_media', 'size_bytes', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('trusted_contacts', 'updated_at', 'TEXT');
ensureColumn('trusted_contacts', 'invite_token_hash', 'TEXT');
ensureColumn('trusted_contacts', 'invite_expires_at', 'TEXT');
ensureColumn('trusted_contacts', 'invitation_accepted_at', 'TEXT');
ensureColumn('journey_sessions', 'trusted_contact_id', 'TEXT REFERENCES trusted_contacts(id) ON DELETE SET NULL');
ensureColumn('journey_sessions', 'updated_at', 'TEXT');
ensureColumn('notifications', 'type', "TEXT NOT NULL DEFAULT 'system'");
ensureColumn('emergency_alerts', 'delivery_channel', "TEXT NOT NULL DEFAULT 'in_app'");
ensureColumn('emergency_alerts', 'resolved_at', 'TEXT');
// Phase 6: SOS lifecycle and privacy-preserving location metadata. Existing historical
// Phase 5 events are treated as resolved; only new SOS activations become active.
ensureColumn('emergency_alerts', 'event_status', "TEXT NOT NULL DEFAULT 'resolved' CHECK(event_status IN ('active','resolved','cancelled'))");
ensureColumn('emergency_alerts', 'note', 'TEXT');
ensureColumn('emergency_alerts', 'location_included', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('emergency_alerts', 'location_accuracy_meters', 'REAL');
ensureColumn('emergency_alerts', 'updated_at', 'TEXT');
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_unique ON users(username COLLATE NOCASE) WHERE username IS NOT NULL AND trim(username) <> ''");
db.exec('CREATE INDEX IF NOT EXISTS idx_reports_owner_created ON incident_reports(owner_user_id, created_at DESC)');
db.exec('CREATE INDEX IF NOT EXISTS idx_contacts_invite_hash ON trusted_contacts(invite_token_hash)');
db.exec('CREATE INDEX IF NOT EXISTS idx_journeys_overdue ON journey_sessions(status, expected_arrival_at)');
db.exec('CREATE INDEX IF NOT EXISTS idx_emergency_alerts_user_status ON emergency_alerts(user_id, event_status, created_at DESC)');
db.exec('CREATE INDEX IF NOT EXISTS idx_emergency_recipients_alert ON emergency_alert_recipients(alert_id, created_at)');

try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_owner_method_unique ON trusted_contacts(owner_user_id, lower(contact_method))'); }
catch (error) { console.warn('Could not add unique trusted-contact index (duplicate legacy contacts may exist):', error.message); }

export const databaseFile = dbPath;
