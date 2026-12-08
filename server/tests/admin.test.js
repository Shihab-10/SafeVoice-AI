import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import {
  getAdminAnalytics,
  getAdminOverview,
  listAdminAuditLogs,
  listAdminEmergencyAlerts,
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '../src/services/admin.js';

function makeDatabase() {
  const database = new Database(':memory:');
  database.pragma('foreign_keys = ON');
  database.exec(readFileSync(new URL('../sqlite/schema.sql', import.meta.url), 'utf8'));
  const insertUser = database.prepare(`INSERT INTO users (id, full_name, email, password_hash, role, is_active)
    VALUES (?, ?, ?, ?, ?, ?)`);
  insertUser.run('admin-1', 'Primary Admin', 'admin@example.com', 'secret-hash', 'admin', 1);
  insertUser.run('admin-2', 'Second Admin', 'admin2@example.com', 'secret-hash', 'admin', 1);
  insertUser.run('reviewer-1', 'Review Person', 'reviewer@example.com', 'secret-hash', 'reviewer', 1);
  insertUser.run('user-1', 'Regular Person', 'user@example.com', 'secret-hash', 'user', 1);
  for (const id of ['admin-1', 'admin-2', 'reviewer-1', 'user-1']) database.prepare('INSERT INTO user_profiles (user_id) VALUES (?)').run(id);
  return database;
}

test('admin overview aggregates users, reports, journeys and active SOS events', () => {
  const database = makeDatabase();
  try {
    database.prepare(`INSERT INTO incident_reports (id, owner_user_id, category, description, status) VALUES
      ('r1','user-1','Harassment','Report one','submitted'),
      ('r2','user-1','Harassment','Report two','verified')`).run();
    database.prepare(`INSERT INTO journey_sessions (id,user_id,destination_label,expected_arrival_at,status)
      VALUES ('j1','user-1','Home',datetime('now','+1 hour'),'active'),
             ('j2','user-1','Office',datetime('now','-1 hour'),'needs_attention')`).run();
    database.prepare(`INSERT INTO emergency_alerts (id,user_id,alert_type,event_status)
      VALUES ('e1','user-1','sos','active')`).run();
    const result = getAdminOverview(database);
    assert.equal(result.users.total, 4);
    assert.equal(result.users.active, 4);
    assert.equal(result.users.admins, 2);
    assert.equal(result.reports.total, 2);
    assert.equal(result.reports.pending, 1);
    assert.equal(result.reports.verified, 1);
    assert.equal(result.journeys.active, 1);
    assert.equal(result.journeys.needsAttention, 1);
    assert.equal(result.emergencies.active, 1);
  } finally { database.close(); }
});

test('admin user list is filtered and never returns password hashes', () => {
  const database = makeDatabase();
  try {
    const rows = listAdminUsers(database, { query: 'Regular', status: 'active', role: 'user' });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, 'user-1');
    assert.equal(rows[0].active, true);
    assert.equal(Object.hasOwn(rows[0], 'password_hash'), false);
    assert.equal(Object.hasOwn(rows[0], 'passwordHash'), false);
  } finally { database.close(); }
});

test('administrator cannot suspend their own account', () => {
  const database = makeDatabase();
  try {
    assert.throws(() => updateAdminUserStatus(database, 'admin-1', 'admin-1', false), { code: 'SELF_ACCOUNT_CHANGE' });
  } finally { database.close(); }
});

test('last active administrator cannot be suspended or demoted', () => {
  const database = makeDatabase();
  try {
    database.prepare("UPDATE users SET is_active = 0 WHERE id = 'admin-2'").run();
    assert.throws(() => updateAdminUserStatus(database, 'reviewer-1', 'admin-1', false), { code: 'LAST_ACTIVE_ADMIN' });
    assert.throws(() => updateAdminUserRole(database, 'reviewer-1', 'admin-1', 'reviewer'), { code: 'LAST_ACTIVE_ADMIN' });
    assert.equal(database.prepare("SELECT role FROM users WHERE id = 'admin-1'").get().role, 'admin');
  } finally { database.close(); }
});

test('user status and role changes write audit records', () => {
  const database = makeDatabase();
  try {
    updateAdminUserStatus(database, 'admin-1', 'user-1', false);
    updateAdminUserRole(database, 'admin-1', 'reviewer-1', 'user');
    const logs = listAdminAuditLogs(database);
    assert.equal(logs.length, 2);
    assert.deepEqual(new Set(logs.map((item) => item.action)), new Set(['user.suspended', 'user.role_changed']));
    assert.ok(logs.every((item) => item.actorName === 'Primary Admin'));
  } finally { database.close(); }
});

test('emergency oversight omits private message, note and precise coordinates', () => {
  const database = makeDatabase();
  try {
    database.prepare(`INSERT INTO emergency_alerts (id,user_id,alert_type,message,note,location_included,location_accuracy_meters,event_status)
      VALUES ('e1','user-1','sos','private message','private note',1,12,'active')`).run();
    const [alert] = listAdminEmergencyAlerts(database);
    assert.equal(alert.eventStatus, 'active');
    assert.equal(alert.locationIncluded, true);
    assert.equal(Object.hasOwn(alert, 'message'), false);
    assert.equal(Object.hasOwn(alert, 'note'), false);
    assert.equal(Object.hasOwn(alert, 'latitude'), false);
    assert.equal(Object.hasOwn(alert, 'longitude'), false);
  } finally { database.close(); }
});

test('analytics returns a seven-day trend and grouped categories', () => {
  const database = makeDatabase();
  try {
    database.prepare(`INSERT INTO incident_reports (id, owner_user_id, category, description, status)
      VALUES ('r1','user-1','Harassment','Report one','submitted'),
             ('r2','user-1','Theft','Report two','verified')`).run();
    const analytics = getAdminAnalytics(database);
    assert.equal(analytics.reportTrend.length, 7);
    assert.equal(analytics.reportCategories.length, 2);
    assert.equal(analytics.reportCategories[0].count, 1);
  } finally { database.close(); }
});
