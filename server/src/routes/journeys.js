import { Router } from 'express';
import { db } from '../db.js';
import { makeId, ok, fail, cleanText, logActivity, createNotification } from '../utils.js';
import { findSelectableJourneyContact } from '../services/journey-contacts.js';

const router = Router();
const mapJourney = (row) => row ? ({
  id: row.id,
  destination: row.destination_label,
  origin: row.origin_label || '',
  arrival: `${row.checkin_interval_minutes} minutes`,
  active: row.status === 'active' || row.status === 'needs_attention',
  needsAttention: row.status === 'needs_attention',
  checkedIn: row.status === 'completed',
  status: row.status,
  contactId: row.trusted_contact_id || '',
  contactName: row.contact_name || 'Not selected',
  expectedArrivalAt: row.expected_arrival_at,
}) : null;

const getCurrent = (userId) => db.prepare(`
  SELECT j.*, c.contact_name
  FROM journey_sessions j
  LEFT JOIN trusted_contacts c ON c.id = j.trusted_contact_id
  WHERE j.user_id = ? AND j.status IN ('active', 'needs_attention')
  ORDER BY j.created_at DESC LIMIT 1
`).get(userId);

router.get('/current', (req, res) => ok(res, mapJourney(getCurrent(req.user.id))));
router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT j.*, c.contact_name
    FROM journey_sessions j
    LEFT JOIN trusted_contacts c ON c.id = j.trusted_contact_id
    WHERE j.user_id = ? ORDER BY j.created_at DESC LIMIT 50
  `).all(req.user.id);
  return ok(res, rows.map(mapJourney));
});

router.post('/', (req, res) => {
  const destination = cleanText(req.body?.destination, 160);
  const origin = cleanText(req.body?.origin, 160);
  const minutes = Number(req.body?.arrivalMinutes || 20);
  const contactId = cleanText(req.body?.contactId, 64) || null;
  if (destination.length < 2) return fail(res, 400, 'Enter your destination.', 'INVALID_DESTINATION');
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) return fail(res, 400, 'Check-in time must be between 5 and 240 minutes.', 'INVALID_ARRIVAL_TIME');
  if (getCurrent(req.user.id)) return fail(res, 409, 'You already have an active journey. Complete or end it before starting another.', 'JOURNEY_ALREADY_ACTIVE');
  if (contactId) {
    const contact = findSelectableJourneyContact(db, req.user.id, contactId);
    if (!contact) return fail(res, 400, 'Choose a saved contact in your Trusted Circle. Contacts who declined an invitation cannot be selected.', 'CONTACT_NOT_AVAILABLE');
  }

  const id = makeId();
  const expected = new Date(Date.now() + minutes * 60_000).toISOString();
  const start = db.transaction(() => {
    db.prepare(`
      INSERT INTO journey_sessions
        (id, user_id, trusted_contact_id, origin_label, destination_label, expected_arrival_at, checkin_interval_minutes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
    `).run(id, req.user.id, contactId, origin || null, destination, expected, minutes);
    logActivity(db, req.user.id, 'journey_started', 'Safe Journey started', `Destination · ${destination}`);
    createNotification(
      db,
      req.user.id,
      'Safe Journey started',
      `Your check-in window is ${minutes} minutes. Remember to check in yourself or share the plan manually.`,
      'journey',
    );
  });
  start();

  const row = db.prepare(`
    SELECT j.*, c.contact_name
    FROM journey_sessions j
    LEFT JOIN trusted_contacts c ON c.id = j.trusted_contact_id
    WHERE j.id = ?
  `).get(id);
  return ok(res, mapJourney(row), 201);
});

router.post('/:journeyId/check-ins', (req, res) => {
  const journey = db.prepare(`
    SELECT * FROM journey_sessions WHERE id = ? AND user_id = ?
  `).get(req.params.journeyId, req.user.id);
  if (!journey) return fail(res, 404, 'Journey not found.', 'JOURNEY_NOT_FOUND');
  if (!['active', 'needs_attention'].includes(journey.status)) {
    return fail(res, 409, 'This journey is no longer active.', 'JOURNEY_NOT_ACTIVE');
  }

  const note = cleanText(req.body?.note, 300);
  const finish = db.transaction(() => {
    db.prepare('INSERT INTO journey_checkins (id, journey_id, note) VALUES (?, ?, ?)')
      .run(makeId(), journey.id, note || null);
    db.prepare(`
      UPDATE journey_sessions
      SET status = 'completed', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ? AND status IN ('active', 'needs_attention')
    `).run(journey.id, req.user.id);
    db.prepare(`
      UPDATE emergency_alerts SET resolved_at = CURRENT_TIMESTAMP
      WHERE journey_id = ? AND alert_type = 'missed_checkin' AND resolved_at IS NULL
    `).run(journey.id);
    logActivity(db, req.user.id, 'journey_completed', 'Safe Journey completed', `${journey.destination_label} · Check-in completed`);
    createNotification(db, req.user.id, 'You checked in safely', 'Your journey has been marked as completed.', 'journey');
  });
  finish();
  return ok(res, { completed: true, journeyId: journey.id });
});

router.post('/:journeyId/cancel', (req, res) => {
  const cancel = db.transaction(() => {
    const result = db.prepare(`
      UPDATE journey_sessions SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ? AND status IN ('active', 'needs_attention')
    `).run(req.params.journeyId, req.user.id);
    if (result.changes) {
      db.prepare(`
        UPDATE emergency_alerts SET resolved_at = CURRENT_TIMESTAMP
        WHERE journey_id = ? AND alert_type = 'missed_checkin' AND resolved_at IS NULL
      `).run(req.params.journeyId);
      logActivity(db, req.user.id, 'journey_cancelled', 'Safe Journey ended', 'The active journey was ended by the user.');
    }
    return result.changes;
  });
  const cancelled = cancel();
  if (!cancelled) return fail(res, 404, 'Active journey not found.', 'JOURNEY_NOT_FOUND');
  return ok(res, { cancelled: true });
});

export default router;
