import 'dotenv/config';
import app from './app.js';
import { db, databaseFile } from './db.js';
import { startSafetyMonitor } from './services/safety-monitor.js';

const port = Number(process.env.PORT || 3001);
const secret = process.env.JWT_SECRET || '';
if (secret.length < 32) {
  console.error('JWT_SECRET is missing or too short. Run `npm run setup` to generate a secure local .env file.');
  process.exit(1);
}

const stopSafetyMonitor = startSafetyMonitor(db);
const server = app.listen(port, () => {
  console.log(`SafeVoice API is running at http://localhost:${port}`);
  console.log(`SQLite database: ${databaseFile}`);
  console.log('Health check: http://localhost:%s/health', port);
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
