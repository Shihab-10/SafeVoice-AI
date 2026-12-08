import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { findSelectableJourneyContact } from '../src/services/journey-contacts.js';

function makeDatabase() {
  const database = new Database(':memory:');
  database.pragma('foreign_keys = ON');
  database.exec(readFileSync(new URL('../sqlite/schema.sql', import.meta.url), 'utf8'));
  database.prepare(`
    INSERT INTO users (id, full_name, email, password_hash)
    VALUES
      ('owner-1', 'Owner One', 'owner1@example.com', 'hash'),
      ('owner-2', 'Owner Two', 'owner2@example.com', 'hash')
  `).run();
  database.prepare(`
    INSERT INTO trusted_contacts
      (id, owner_user_id, contact_name, contact_method, consent_status)
    VALUES
      ('accepted-1', 'owner-1', 'Accepted Contact', '+8801700000001', 'accepted'),
      ('pending-1', 'owner-1', 'Pending Contact', '+8801700000002', 'pending'),
      ('declined-1', 'owner-1', 'Declined Contact', '+8801700000003', 'declined'),
      ('other-owner-1', 'owner-2', 'Other Owner Contact', '+8801700000004', 'pending')
  `).run();
  return database;
}

test('accepted and pending contacts belonging to the user can be selected for a journey', () => {
  const database = makeDatabase();
  try {
    assert.equal(findSelectableJourneyContact(database, 'owner-1', 'accepted-1').consent_status, 'accepted');
    assert.equal(findSelectableJourneyContact(database, 'owner-1', 'pending-1').consent_status, 'pending');
  } finally {
    database.close();
  }
});

test('declined, unknown, and another user contacts cannot be selected', () => {
  const database = makeDatabase();
  try {
    assert.equal(findSelectableJourneyContact(database, 'owner-1', 'declined-1'), null);
    assert.equal(findSelectableJourneyContact(database, 'owner-1', 'missing-1'), null);
    assert.equal(findSelectableJourneyContact(database, 'owner-1', 'other-owner-1'), null);
    assert.equal(findSelectableJourneyContact(database, 'owner-2', 'pending-1'), null);
  } finally {
    database.close();
  }
});