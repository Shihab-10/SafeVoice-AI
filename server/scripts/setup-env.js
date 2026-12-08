import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const envPath = resolve(root, '.env');
const examplePath = resolve(root, '.env.example');
if (existsSync(envPath)) {
  const current = readFileSync(envPath, 'utf8');
  if (/^JWT_SECRET=.{32,}$/m.test(current)) {
    console.log('.env already exists and contains a sufficiently long JWT_SECRET. Keeping it unchanged.');
    process.exit(0);
  }
}
const base = existsSync(envPath) ? readFileSync(envPath, 'utf8') : existsSync(examplePath) ? readFileSync(examplePath, 'utf8') : '';
const secret = randomBytes(48).toString('base64url');
const lines = base.split(/\r?\n/).filter((line) => !line.startsWith('JWT_SECRET='));
lines.unshift(`JWT_SECRET=${secret}`);
writeFileSync(envPath, `${lines.join('\n').trim()}\n`, { flag: 'w', mode: 0o600 });
console.log('Created a local .env file with a fresh JWT_SECRET. Keep this file private and never commit it.');
