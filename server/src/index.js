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

// Free Render instances do not provide dashboard Shell access. Create the first
// admin from server-only environment variables when the ephemeral demo database
// is empty. The password is hashed and never printed or sent to the browser.
async function bootstrapAdminFromEnvironment() {
  const fullName = String(process.env.ADMIN_BOOTSTRAP_NAME || '').trim();
  const username = String(process.env.ADMIN_BOOTSTRAP_USERNAME || '').trim();
  const email = String(process.env.ADMIN_BOOTSTRAP_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_BOOTSTRAP_PASSWORD || '');

  if (!fullName && !username && !email && !password) {
    console.warn('[SafeVoice] No admin bootstrap credentials configured. Admin account must be provisioned separately.');
    return;
  }
  if (!fullName || fullName.length < 2 || fullName.length > 80 ||
      username.length < 3 || username.length > 80 ||
      !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ||
      password.length < 8 || password.length > 128) {
    throw new Error('Admin bootstrap configuration is incomplete or invalid. Set ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_USERNAME, ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD (8–128 characters).');
  }

  const byUsername = db.prepare('SELECT id, role FROM users WHERE username = ? COLLATE NOCASE').get(username);
  const byEmail = db.prepare('SELECT id, role FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (byUsername && byEmail && byUsername.id !== byEmail.id) {
    throw new Error('Admin bootstrap username and email already belong to different accounts.');
  }
  const existing = byUsername || byEmail;
  if (existing) {
    if (existing.role !== 'admin') {
      throw new Error('Admin bootstrap credentials match a non-admin account. Choose a dedicated admin email and username.');
    }
    console.log('[SafeVoice] Administrator account already exists; existing credentials were left unchanged.');
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const id = randomUUID();
  const create = db.transaction(() => {
    db.prepare(`INSERT INTO users
      (id, full_name, username, email, password_hash, role, is_active, must_change_password)
      VALUES (?, ?, ?, ?, ?, 'admin', 1, 1)`)
      .run(id, fullName, username, email, passwordHash);
    db.prepare('INSERT INTO user_profiles (user_id) VALUES (?)').run(id);
  });
  create();
  console.log(`[SafeVoice] Initial administrator account created for username: ${username}`);
  console.log('[SafeVoice] The first admin sign-in must set a new private password.');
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
  console.log(`\\n${signal} received. Closing SafeVoice API...`);
  stopSafetyMonitor();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
