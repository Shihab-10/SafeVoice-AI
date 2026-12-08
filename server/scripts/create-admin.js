import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { db } from '../src/db.js';

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('Run this command in an interactive PowerShell or terminal window so the password can be entered privately.'));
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
      const text = chunk.toString('utf8');
      for (const char of text) {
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
  console.log('\nSafeVoice AI — Create an administrator account\n');
  const fullName = (await rl.question('Full name: ')).trim();
  const email = (await rl.question('Email: ')).trim().toLowerCase();
  rl.close();
  const password = await readHidden('Password (minimum 12 characters; input hidden): ');
  if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12) {
    throw new Error('Invalid details. Name, valid email and a password of at least 12 characters are required.');
  }
  if (db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(email)) {
    throw new Error('An account with that email already exists.');
  }
  const id = randomUUID();
  const hash = await bcrypt.hash(password, 12);
  const tx = db.transaction(() => {
    db.prepare(`INSERT INTO users (id, full_name, email, password_hash, role) VALUES (?, ?, ?, ?, 'admin')`).run(id, fullName, email, hash);
    db.prepare('INSERT INTO user_profiles (user_id) VALUES (?)').run(id);
  });
  tx();
  console.log(`\nAdministrator created successfully: ${email}`);
} catch (error) {
  console.error(`\nCould not create administrator: ${error.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  db.close();
}
