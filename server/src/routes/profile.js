import { Router } from 'express';
import { db } from '../db.js';
import { ok, fail, cleanText, toPublicUser } from '../utils.js';

const router = Router();
router.get('/', (req, res) => {
  const profile = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(req.user.id) || {};
  return ok(res, { user: toPublicUser(req.user, profile), phone: profile.phone || '', city: profile.city || '' });
});

router.patch('/', (req, res) => {
  const fullName = req.body?.fullName === undefined ? req.user.full_name : cleanText(req.body.fullName, 80);
  const phone = req.body?.phone === undefined ? undefined : cleanText(req.body.phone, 30);
  const city = req.body?.city === undefined ? undefined : cleanText(req.body.city, 80);
  const preferredLanguage = req.body?.preferredLanguage === undefined ? undefined : req.body.preferredLanguage;
  const privateMode = req.body?.privateMode === undefined ? undefined : Boolean(req.body.privateMode);
  const safetyNotifications = req.body?.safetyNotifications === undefined ? undefined : Boolean(req.body.safetyNotifications);
  if (fullName.length < 2) return fail(res, 400, 'Name must contain at least 2 characters.', 'INVALID_NAME');
  if (preferredLanguage !== undefined && !['en', 'bn'].includes(preferredLanguage)) return fail(res, 400, 'Unsupported language.', 'INVALID_LANGUAGE');

  const update = db.transaction(() => {
    db.prepare('UPDATE users SET full_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(fullName, req.user.id);
    const fields = [];
    const values = [];
    if (phone !== undefined) { fields.push('phone = ?'); values.push(phone || null); }
    if (city !== undefined) { fields.push('city = ?'); values.push(city || null); }
    if (preferredLanguage !== undefined) { fields.push('preferred_language = ?'); values.push(preferredLanguage); }
    if (privateMode !== undefined) { fields.push('private_mode = ?'); values.push(privateMode ? 1 : 0); }
    if (safetyNotifications !== undefined) { fields.push('safety_notifications = ?'); values.push(safetyNotifications ? 1 : 0); }
    if (fields.length) db.prepare(`UPDATE user_profiles SET ${fields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`).run(...values, req.user.id);
  });
  update();
  const user = db.prepare('SELECT id, full_name, email, role FROM users WHERE id = ?').get(req.user.id);
  const profile = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(req.user.id);
  return ok(res, { user: toPublicUser(user, profile), phone: profile.phone || '', city: profile.city || '' });
});
export default router;
