import { randomUUID } from 'node:crypto';
import { createNotification, logActivity } from '../utils.js';

const makeId = () => randomUUID();

export function processOverdueJourneys(db, {
  now = new Date(),
  graceMinutes = Number(process.env.CHECKIN_GRACE_MINUTES || 5),
} = {}) {
  const safeGrace = Number.isFinite(graceMinutes) ? Math.max(0, Math.min(60, graceMinutes)) : 5;
  const cutoff = new Date(now.getTime() - safeGrace * 60_000).toISOString();

  const overdue = db.prepare(`
    SELECT id, user_id, destination_label, expected_arrival_at
    FROM journey_sessions
    WHERE status = 'active' AND expected_arrival_at <= ?
    ORDER BY expected_arrival_at ASC
  `).all(cutoff);

  if (!overdue.length) return 0;

  const process = db.transaction((rows) => {
    let changed = 0;
    for (const journey of rows) {
      const update = db.prepare(`
        UPDATE journey_sessions
        SET status = 'needs_attention', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'active'
      `).run(journey.id);
      if (!update.changes) continue;

      db.prepare(`
        INSERT INTO emergency_alerts
          (id, user_id, journey_id, alert_type, message, delivery_status, delivery_channel)
        VALUES (?, ?, ?, 'missed_checkin', ?, 'sent', 'in_app')
      `).run(
        makeId(),
        journey.user_id,
        journey.id,
        'The expected check-in time passed. This is an in-app reminder only; no trusted contact or emergency service was notified.',
      );

      logActivity(
        db,
        journey.user_id,
        'journey_checkin_overdue',
        'Safe Journey check-in is overdue',
        `Check-in time passed for ${journey.destination_label}.`,
      );
      createNotification(
        db,
        journey.user_id,
        'Please check in',
        `Your planned check-in time for ${journey.destination_label} has passed. If you are safe, open Safe Journey and check in. No one else has been notified.`,
        'journey_overdue',
      );
      changed += 1;
    }
    return changed;
  });

  return process(overdue);
}

export function startSafetyMonitor(db, {
  intervalMs = Number(process.env.SAFETY_MONITOR_INTERVAL_MS || 15_000),
  graceMinutes = Number(process.env.CHECKIN_GRACE_MINUTES || 5),
  onError = (error) => console.error('[SafeVoice safety monitor]', error),
} = {}) {
  const interval = Number.isFinite(intervalMs) ? Math.max(5_000, intervalMs) : 15_000;
  const run = () => {
    try {
      const changed = processOverdueJourneys(db, { graceMinutes });
      if (changed) console.log(`[SafeVoice] ${changed} overdue journey(s) moved to needs-attention.`);
    } catch (error) {
      onError(error);
    }
  };

  run();
  const timer = setInterval(run, interval);
  timer.unref?.();
  return () => clearInterval(timer);
}
