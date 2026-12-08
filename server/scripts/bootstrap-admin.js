import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { db } from '../src/db.js';

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('Run this command in an interactive PowerShell terminal so the password can be entered privately.'));
      return;
    }
    output.write(prompt);
    let value = '';
    const previousRawMode = input.isRaw;
    input.setRawMode(true);
    input.resume();
    const finish = (error) => {
      input.setRawMode(previousRawMode || false);
      input.pause();
      input.removeListener('data', onData);
      output.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\u0003') return finish(new Error('Cancelled.'));
        if (char === '\r' || char === '\n') return finish();
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else if (char >= ' ') value += char;
      }
    };
    input.on('data', onData);
  });
}

const rl = readline.createInterface({ input, output });
try {
  const defaultUsername = 'Sadia Tabassum Raisa';
  const defaultEmail = 'sadia.tabassum.raisa@safevoice.local';
  console.log('\nSafeVoice AI — Secure administrator setup');
  console.log('The temporary password is entered privately and will never be printed.\n');

  const usernameInput = (await rl.question(`Admin username [${defaultUsername}]: `)).trim();
  const username = usernameInput || defaultUsername;
  const emailInput = (await rl.question(`Admin email [${defaultEmail}]: `)).trim().toLowerCase();
  const email = emailInput || defaultEmail;
  rl.close();

  const password = await readHidden('Temporary password (minimum 8 characters; input hidden): ');
  if (username.length < 3 || username.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 128) {
    throw new Error('Invalid details. Username must be 3–80 characters, email must be valid, and temporary password must be 8–128 characters.');
  }

  const byUsername = db.prepare('SELECT id, role, email FROM users WHERE username = ? COLLATE NOCASE').get(username);
  const byEmail = db.prepare('SELECT id, role, username FROM users WHERE email = ? COLLATE NOCASE').get(email);
  if (byUsername && byEmail && byUsername.id !== byEmail.id) {
    throw new Error('That username and email belong to different accounts. Resolve the account conflict before continuing.');
  }
  const existing = byUsername || byEmail;
  if (existing && !['admin', 'reviewer'].includes(existing.role)) {
    throw new Error('The supplied username or email belongs to a regular user account. For safety, it will not be promoted automatically.');
  }

  const id = existing?.id || randomUUID();
  const hash = await bcrypt.hash(password, 12);
  const tx = db.transaction(() => {
    if (existing) {
      db.prepare(`UPDATE users
        SET full_name = ?, username = ?, email = ?, password_hash = ?, role = 'admin',
            is_active = 1, must_change_password = 1, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?`).run(username, username, email, hash, id);
    } else {
      db.prepare(`INSERT INTO users
        (id, full_name, username, email, password_hash, role, is_active, must_change_password)
        VALUES (?, ?, ?, ?, ?, 'admin', 1, 1)`).run(id, username, username, email, hash);
    }
    db.prepare('INSERT OR IGNORE INTO user_profiles (user_id) VALUES (?)').run(id);
  });
  tx();

  console.log('\n[PASS] Administrator account is ready.');
  console.log(`Username: ${username}`);
  console.log('Temporary password: saved securely (not displayed).');
  console.log('First admin sign-in will require a new password of at least 12 characters.');
  console.log('The public Admin Portal does not display passwords.');
} catch (error) {
  console.error(`\n[FAIL] ${error.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  db.close();
}
