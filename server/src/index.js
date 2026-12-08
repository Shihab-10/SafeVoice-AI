import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import app from './app.js';
import { db, databaseFile } from './db.js';
import { startSafetyMonitor } from './services/safety-monitor.js';

const port = Number(process.env.PORT || 3001);
const secret = process.env.JWT_SECRET || '';
if (secret.length < 32) {
  console.error('JWT_SECRET is missing or too short. Configure a secure secret in the hosting environment.');
  process.exit(1);
}

// Public classroom demo account. The frontend shows the matching demo credentials;
// keep the password in the hosting environment rather than committing it to source control.
// Set SAFEVOICE_DEMO_MODE=false when switching this deployment to private administrator setup.
async function bootstrapAdminFromEnvironment() {
  const demoMode = String(process.env.SAFEVOICE_DEMO_MODE || 'true').toLowerCase() !== 'false';
  const fullName = demoMode ? 'Sadia Tabassum Raisa' : String(process.env.ADMIN_BOOTSTRAP_NAME || '').trim();
  const username = demoMode ? 'Sadia Tabassum Raisa' : String(process.env.ADMIN_BOOTSTRAP_USERNAME || '').trim();
  const email = demoMode
    ? String(process.env.ADMIN_BOOTSTRAP_EMAIL || 'sadia.tabassum.raisa@safevoice.demo').trim().toLowerCase()
    : String(process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_BOOTSTRAP_PASSWORD || '');

  if (!password) {
    console.warn('[SafeVoice] Admin account was not synchronized. Set ADMIN_BOOTSTRAP_PASSWORD in the hosting environment.');
    return;
  }
  if (!fullName || fullName.length < 2 || fullName.length > 80 ||
      username.length < 3 || username.length > 80 ||
      !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ||
      password.length < 8 || password.length > 128) {
    throw new Error('Admin bootstrap configuration is incomplete or invalid. Check the admin name, username, email and password environment variables.');
  }

  const byUsername = db.prepare('SELECT id, role FROM users WHERE username = ? COLLATE NOCASE').get(username);
  const byEmail = db.prepare('SELECT id, role FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (byUsername && byEmail && byUsername.id !== byEmail.id) {
    throw new Error('Admin bootstrap username and email already belong to different accounts.');
  }
  const existing = byUsername || byEmail;
  if (existing && !['admin', 'reviewer'].includes(existing.role)) {
    throw new Error('Admin bootstrap credentials match a regular user account. Resolve the account conflict before continuing.');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const id = existing?.id || randomUUID();
  const syncAdmin = db.transaction(() => {
    if (existing) {
      db.prepare(`UPDATE users
        SET full_name = ?, username = ?, email = ?, password_hash = ?, role = 'admin',
            is_active = 1, must_change_password = 0, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`).run(fullName, username, email, passwordHash, id);
    } else {
      db.prepare(`INSERT INTO users
        (id, full_name, username, email, password_hash, role, is_active, must_change_password)
        VALUES (?, ?, ?, ?, ?, 'admin', 1, 0)`)
        .run(id, fullName, username, email, passwordHash);
    }
    db.prepare('INSERT OR IGNORE INTO user_profiles (user_id) VALUES (?)').run(id);
  });
  syncAdmin();
  console.log(`[SafeVoice] ${demoMode ? 'Public demo' : 'Bootstrap'} administrator credentials synchronized for username: ${username}`);
}

await bootstrapAdminFromEnvironment();

const stopSafetyMonitor = startSafetyMonitor(db);
const server = app.listen(port, () => {
  console.log(`SafeVoice app and API are running on port ${port}`);
  console.log(`SQLite database: ${databaseFile}`);
  console.log('Health check: /health');
  console.log('Safety monitor: missed check-ins are checked every %s seconds (in-app only).', Math.max(5_000, Number(process.env.SAFETY_MONITOR_INTERVAL_MS || 15_000)) / 1000);
});

function shutdown(signal) {
  console.log(`\n${signal} received. Closing SafeVoice API...`);
  stopSafetyMonitor();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
