import { makeId, logActivity, createNotification } from '../utils.js';

function serviceError(status, message, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function mapRecipient(row) {
  return {
    id: row.id,
    contactId: row.contact_id,
    name: row.contact_name_snapshot,
    method: row.contact_method_snapshot,
    channel: row.channel,
    shareStatus: row.share_status,
  };
}

export function mapEmergencyAlert(database, row) {
  if (!row) return null;
  const recipients = database.prepare(`
    SELECT id, contact_id, contact_name_snapshot, contact_method_snapshot, channel, share_status
    FROM emergency_alert_recipients WHERE alert_id = ? ORDER BY created_at ASC
  `).all(row.id).map(mapRecipient);
  return {
    id: row.id,
    eventStatus: row.event_status,
    note: row.note || '',
    locationIncluded: Boolean(row.location_included),
    locationAccuracyMeters: row.location_accuracy_meters == null ? null : Number(row.location_accuracy_meters),
    createdAt: row.created_at,
    resolvedAt: row.resolved_at || null,
    deliveryChannel: row.delivery_channel,
    externalDelivery: false,
    recipients,
  };
}

export function getActiveEmergencyAlert(database, userId) {
  const row = database.prepare(`
    SELECT * FROM emergency_alerts
    WHERE user_id = ? AND event_status = 'active'
    ORDER BY created_at DESC LIMIT 1
  `).get(userId);
  return mapEmergencyAlert(database, row);
}

export function listEmergencyAlerts(database, userId, limit = 20) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  const rows = database.prepare(`
    SELECT * FROM emergency_alerts WHERE user_id = ?
    ORDER BY created_at DESC LIMIT ?
  `).all(userId, safeLimit);
  return rows.map((row) => mapEmergencyAlert(database, row));
}

export function createEmergencyAlert(database, userId, input) {
  if (getActiveEmergencyAlert(database, userId)) {
    throw serviceError(409, 'An SOS event is already active. Resolve it before starting another.', 'EMERGENCY_ALREADY_ACTIVE');
  }

  const contactIds = [...new Set((input.contactIds || []).filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))];
  if (contactIds.length > 5) throw serviceError(400, 'Choose no more than five trusted contacts.', 'TOO_MANY_EMERGENCY_CONTACTS');

  let contacts = [];
  if (contactIds.length) {
    const placeholders = contactIds.map(() => '?').join(',');
    contacts = database.prepare(`
      SELECT id, contact_name, contact_method
      FROM trusted_contacts
      WHERE owner_user_id = ? AND consent_status = 'accepted' AND id IN (${placeholders})
    `).all(userId, ...contactIds);
    if (contacts.length !== contactIds.length) {
      throw serviceError(400, 'One or more selected contacts are not accepted members of your Trusted Circle.', 'CONTACTS_NOT_AVAILABLE');
    }
  }

  const activeJourney = database.prepare(`
    SELECT id FROM journey_sessions WHERE user_id = ? AND status IN ('active','needs_attention')
    ORDER BY created_at DESC LIMIT 1
  `).get(userId);
  const id = makeId();
  const note = String(input.note || '').trim().slice(0, 300);
  const locationIncluded = input.locationIncluded === true;
  const accuracy = locationIncluded && Number.isFinite(input.locationAccuracyMeters)
    ? Math.max(0, Math.min(10000, Number(input.locationAccuracyMeters)))
    : null;
  const message = 'SOS event recorded in SafeVoice. No external message or emergency call was sent automatically.';

  const save = database.transaction(() => {
    database.prepare(`
      INSERT INTO emergency_alerts
        (id, user_id, journey_id, alert_type, message, delivery_status, delivery_channel,
         event_status, note, location_included, location_accuracy_meters, updated_at)
      VALUES (?, ?, ?, 'user_requested_help', ?, 'sent', 'in_app', 'active', ?, ?, ?, CURRENT_TIMESTAMP)
    `).run(id, userId, activeJourney?.id || null, message, note || null, locationIncluded ? 1 : 0, accuracy);

    const insertRecipient = database.prepare(`
      INSERT INTO emergency_alert_recipients
        (id, alert_id, contact_id, contact_name_snapshot, contact_method_snapshot, channel)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const contact of contacts) {
      const method = String(contact.contact_method || '').trim();
      const channel = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(method) ? 'email' : 'whatsapp';
      insertRecipient.run(makeId(), id, contact.id, contact.contact_name, method, channel);
    }

    logActivity(database, userId, 'emergency_sos_activated', 'Emergency SOS activated',
      `Private SOS recorded${locationIncluded ? ' · current location was added for manual sharing' : ''}. No external alert was sent.`);
    createNotification(database, userId, 'Emergency SOS recorded',
      'Your SOS is saved in SafeVoice. Choose a sharing action or call emergency services if needed. No external message was sent automatically.', 'emergency');
  });
  save();

  const row = database.prepare('SELECT * FROM emergency_alerts WHERE id = ? AND user_id = ?').get(id, userId);
  return mapEmergencyAlert(database, row);
}

export function closeEmergencyAlert(database, userId, alertId, outcome = 'resolved') {
  if (!['resolved', 'cancelled'].includes(outcome)) {
    throw serviceError(400, 'Invalid SOS outcome.', 'INVALID_EMERGENCY_OUTCOME');
  }
  const row = database.prepare('SELECT * FROM emergency_alerts WHERE id = ? AND user_id = ?').get(alertId, userId);
  if (!row) throw serviceError(404, 'SOS event not found.', 'EMERGENCY_NOT_FOUND');
  if (row.event_status !== 'active') {
    throw serviceError(409, 'This SOS event is no longer active.', 'EMERGENCY_NOT_ACTIVE');
  }

  const title = outcome === 'resolved' ? 'SOS marked safe' : 'SOS cancelled';
  const detail = outcome === 'resolved'
    ? 'You marked this safety event as resolved.'
    : 'You cancelled this SOS event. No external alert was sent.';
  const close = database.transaction(() => {
    const result = database.prepare(`
      UPDATE emergency_alerts
      SET event_status = ?, resolved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND user_id = ? AND event_status = 'active'
    `).run(outcome, alertId, userId);
    if (!result.changes) throw serviceError(409, 'This SOS event has already been closed.', 'EMERGENCY_NOT_ACTIVE');
    logActivity(database, userId, outcome === 'resolved' ? 'emergency_sos_resolved' : 'emergency_sos_cancelled', title, detail);
    createNotification(database, userId, title, detail, 'emergency');
  });
  close();
  const updated = database.prepare('SELECT * FROM emergency_alerts WHERE id = ? AND user_id = ?').get(alertId, userId);
  return mapEmergencyAlert(database, updated);
}
