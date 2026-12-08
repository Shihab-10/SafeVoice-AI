import 'dotenv/config';
import { db, databaseFile } from '../src/db.js';

try {
  const result = db.prepare('PRAGMA integrity_check').get();
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((row) => row.name);
  if (result.integrity_check !== 'ok') throw new Error(`SQLite integrity check failed: ${result.integrity_check}`);
  console.log('SQLite database is healthy.');
  console.log(`Database file: ${databaseFile}`);
  console.log(`Tables: ${tables.join(', ')}`);
} finally { db.close(); }
