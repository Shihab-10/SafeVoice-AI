import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { createEmergencyAlert, getActiveEmergencyAlert, listEmergencyAlerts, closeEmergencyAlert } from '../src/services/emergency.js';

function makeDatabase() {
  const database = new Database(':memory:');
  database.exec(readFileSync(new URL('../sqlite/schema.sql', import.meta.url), 'utf8'));
  database.prepare(`INSERT INTO users (id, full_name, email, password_hash) VALUES ('u1', 'Test User', 'test@example.com', 'hash')`).run();
  database.prepare(`INSERT INTO user_profiles (user_id) VALUES ('u1')`).run();
  database.prepare(`INSERT INTO trusted_contacts (id, owner_user_id, contact_name, contact_method, consent_status) VALUES ('c1','u1','Trusted Friend','+8801700000000','accepted'), ('c2','u1','Pending Friend','pending@example.com','pending')`).run();
  return database;
}

test('SOS activation stores a private event and prepares only accepted contacts', () => {
  const database = makeDatabase();
  try {
    const alert = createEmergencyAlert(database, 'u1', {
      note: 'Please call me', locationIncluded: true, locationAccuracyMeters: 18, contactIds: ['c1'],
    });
    assert.equal(alert.eventStatus, 'active');
    assert.equal(alert.locationIncluded, true);
    assert.equal(alert.locationAccuracyMeters, 18);
    assert.equal(alert.deliveryChannel, 'in_app');
    assert.equal(alert.externalDelivery, false);
    assert.equal(alert.recipients.length, 1);
    assert.equal(alert.recipients[0].channel, 'whatsapp');
    assert.equal(alert.recipients[0].shareStatus, 'prepared');
    const stored = database.prepare('SELECT message, note, location_included FROM emergency_alerts WHERE id = ?').get(alert.id);
    assert.equal(stored.note, 'Please call me');
    assert.equal(stored.location_included, 1);
    assert.match(stored.message, /No external message/);
    assert.equal(database.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1' AND type = 'emergency'").get().n, 1);
    assert.equal(database.prepare("SELECT COUNT(*) AS n FROM activity_logs WHERE user_id = 'u1' AND activity_type = 'emergency_sos_activated'").get().n, 1);
  } finally { database.close(); }
});

test('SOS cannot select a pending or another user contact', () => {
  const database = makeDatabase();
  try {
    assert.throws(() => createEmergencyAlert(database, 'u1', { contactIds: ['c2'] }), (error) => error.code === 'CONTACTS_NOT_AVAILABLE');
    assert.throws(() => createEmergencyAlert(database, 'u2', { contactIds: ['c1'] }), (error) => error.code === 'CONTACTS_NOT_AVAILABLE');
  } finally { database.close(); }
});

test('only one active SOS event can exist per user', () => {
  const database = makeDatabase();
  try {
    createEmergencyAlert(database, 'u1', { contactIds: [] });
    assert.throws(() => createEmergencyAlert(database, 'u1', { contactIds: [] }), (error) => error.code === 'EMERGENCY_ALREADY_ACTIVE');
  } finally { database.close(); }
});

test('user can resolve an active SOS and it leaves the active list', () => {
  const database = makeDatabase();
  try {
    const created = createEmergencyAlert(database, 'u1', { contactIds: [] });
    const resolved = closeEmergencyAlert(database, 'u1', created.id, 'resolved');
    assert.equal(resolved.eventStatus, 'resolved');
    assert.equal(getActiveEmergencyAlert(database, 'u1'), null);
    assert.equal(listEmergencyAlerts(database, 'u1').length, 1);
    assert.throws(() => closeEmergencyAlert(database, 'u1', created.id, 'resolved'), (error) => error.code === 'EMERGENCY_NOT_ACTIVE');
  } finally { database.close(); }
});

test('user can cancel a false alarm without affecting another account', () => {
  const database = makeDatabase();
  try {
    const created = createEmergencyAlert(database, 'u1', { contactIds: [] });
    assert.throws(() => closeEmergencyAlert(database, 'u2', created.id, 'cancelled'), (error) => error.code === 'EMERGENCY_NOT_FOUND');
    const cancelled = closeEmergencyAlert(database, 'u1', created.id, 'cancelled');
    assert.equal(cancelled.eventStatus, 'cancelled');
  } finally { database.close(); }
});
