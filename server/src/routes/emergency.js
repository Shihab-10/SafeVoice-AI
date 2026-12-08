import { Router } from 'express';
import { ok, fail } from '../utils.js';
import {
  closeEmergencyAlert,
  createEmergencyAlert,
  getActiveEmergencyAlert,
  listEmergencyAlerts,
  mapEmergencyAlert,
} from '../services/emergency.js';
import { db } from '../db.js';

const router = Router();

function respondWithServiceError(res, error) {
  if (error?.status) return fail(res, error.status, error.message, error.code || 'EMERGENCY_REQUEST_FAILED');
  throw error;
}

router.get('/active', (req, res) => ok(res, getActiveEmergencyAlert(db, req.user.id)));
router.get('/', (req, res) => ok(res, listEmergencyAlerts(db, req.user.id)));
router.get('/:alertId', (req, res) => {
  const row = db.prepare('SELECT * FROM emergency_alerts WHERE id = ? AND user_id = ?').get(req.params.alertId, req.user.id);
  if (!row) return fail(res, 404, 'SOS event not found.', 'EMERGENCY_NOT_FOUND');
  return ok(res, mapEmergencyAlert(db, row));
});

router.post('/', (req, res) => {
  const note = String(req.body?.note || '').trim();
  if (note.length > 300) return fail(res, 400, 'Keep the emergency note under 300 characters.', 'NOTE_TOO_LONG');
  const locationIncluded = req.body?.locationIncluded === true;
  const rawAccuracy = req.body?.locationAccuracyMeters;
  const accuracy = rawAccuracy == null ? null : Number(rawAccuracy);
  if (locationIncluded && accuracy != null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000)) {
    return fail(res, 400, 'Location accuracy value is invalid.', 'INVALID_LOCATION_ACCURACY');
  }
  const contactIds = Array.isArray(req.body?.contactIds) ? req.body.contactIds : [];
  if (contactIds.length > 5 || contactIds.some((id) => typeof id !== 'string' || id.length > 64)) {
    return fail(res, 400, 'Choose up to five valid trusted contacts.', 'INVALID_CONTACT_SELECTION');
  }
  try {
    const alert = createEmergencyAlert(db, req.user.id, {
      note,
      locationIncluded,
      locationAccuracyMeters: accuracy,
      contactIds,
    });
    return ok(res, alert, 201);
  } catch (error) {
    return respondWithServiceError(res, error);
  }
});

router.post('/:alertId/resolve', (req, res) => {
  try {
    return ok(res, closeEmergencyAlert(db, req.user.id, req.params.alertId, 'resolved'));
  } catch (error) {
    return respondWithServiceError(res, error);
  }
});

router.post('/:alertId/cancel', (req, res) => {
  try {
    return ok(res, closeEmergencyAlert(db, req.user.id, req.params.alertId, 'cancelled'));
  } catch (error) {
    return respondWithServiceError(res, error);
  }
});

export default router;
