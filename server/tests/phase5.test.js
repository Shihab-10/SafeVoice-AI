import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { processOverdueJourneys } from '../src/services/safety-monitor.js';
import {
  createInvitationToken,
  hashInvitationToken,
  isValidInvitationToken,
  invitationExpiry,
} from '../src/services/invitations.js';

function makeDatabase() {
  const database = new Database(':memory:');
  database.exec(readFileSync(new URL('../sqlite/schema.sql', import.meta.url), 'utf8'));
  database.prepare(`INSERT INTO users (id, full_name, email, password_hash) VALUES ('u1', 'Test User', 'test@example.com', 'hash')`).run();
  database.prepare(`INSERT INTO user_profiles (user_id) VALUES ('u1')`).run();
  return database;
}

test('missed check-in moves once to needs_attention and creates in-app records', () => {
  const database = makeDatabase();
  try {
    database.prepare(`
      INSERT INTO journey_sessions
        (id, user_id, destination_label, expected_arrival_at, checkin_interval_minutes, status)
      VALUES ('j1', 'u1', 'Home', '2026-12-08T11:40:00.000Z', 20, 'active')
    `).run();

    const now = new Date('2026-12-08T12:00:00.000Z');
    assert.equal(processOverdueJourneys(database, { now, graceMinutes: 5 }), 1);
    assert.equal(database.prepare(`SELECT status FROM journey_sessions WHERE id = 'j1'`).get().status, 'needs_attention');

    const alert = database.prepare(`SELECT delivery_status, delivery_channel, resolved_at FROM emergency_alerts WHERE journey_id = 'j1'`).get();
    assert.deepEqual(alert, { delivery_status: 'sent', delivery_channel: 'in_app', resolved_at: null });
    assert.equal(database.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1' AND type = 'journey_overdue'`).get().n, 1);
    assert.equal(database.prepare(`SELECT COUNT(*) AS n FROM activity_logs WHERE user_id = 'u1' AND activity_type = 'journey_checkin_overdue'`).get().n, 1);

    assert.equal(processOverdueJourneys(database, { now, graceMinutes: 5 }), 0);
    assert.equal(database.prepare(`SELECT COUNT(*) AS n FROM emergency_alerts WHERE journey_id = 'j1'`).get().n, 1);
  } finally {
    database.close();
  }
});

test('journeys inside the grace period are not marked overdue', () => {
  const database = makeDatabase();
  try {
    database.prepare(`
      INSERT INTO journey_sessions
        (id, user_id, destination_label, expected_arrival_at, checkin_interval_minutes, status)
      VALUES ('j2', 'u1', 'Campus', '2026-12-08T11:58:00.000Z', 20, 'active')
    `).run();
    assert.equal(processOverdueJourneys(database, {
      now: new Date('2026-12-08T12:00:00.000Z'),
      graceMinutes: 5,
    }), 0);
    assert.equal(database.prepare(`SELECT status FROM journey_sessions WHERE id = 'j2'`).get().status, 'active');
  } finally {
    database.close();
  }
});

test('invitation tokens are random-looking, hashable, and validated', () => {
  const token = createInvitationToken();
  assert.equal(isValidInvitationToken(token), true);
  assert.equal(token.length, 43);
  assert.match(hashInvitationToken(token), /^[a-f0-9]{64}$/);
  assert.notEqual(hashInvitationToken(token), token);
  assert.equal(isValidInvitationToken('not-a-token'), false);
});

test('invitation expiry defaults to seven days', () => {
  const now = Date.parse('2026-12-08T00:00:00.000Z');
  assert.equal(invitationExpiry(7, now), '2026-12-15T00:00:00.000Z');
});
