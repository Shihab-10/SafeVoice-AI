import { randomUUID } from 'node:crypto';

export const makeId = () => randomUUID();
export const makeReportCode = () => `SV-${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`;
export const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
export const fail = (res, status, message, code = 'REQUEST_FAILED') =>
  res.status(status).json({ success: false, error: { message, code } });
export const cleanText = (value, max = 5000) => String(value ?? '').trim().slice(0, max);
export const toPublicUser = (user, profile = {}) => ({
  id: user.id,
  fullName: user.full_name,
  email: user.email,
  username: user.username || null,
  role: user.role,
  mustChangePassword: Boolean(user.must_change_password),
  preferredLanguage: profile.preferred_language || 'en',
  privateMode: Boolean(profile.private_mode ?? 1),
  safetyNotifications: Boolean(profile.safety_notifications ?? 1),
});
export const formatStatus = (value = '') => { const text = String(value).replaceAll('_', ' '); return text ? text[0].toUpperCase() + text.slice(1) : text; };
export const formatDate = (value) => value ? new Date(value.replace(' ', 'T') + (value.endsWith('Z') ? '' : 'Z')).toISOString() : null;

export function logActivity(db, userId, type, title, detail = '') {
  db.prepare(`INSERT INTO activity_logs (id, user_id, activity_type, title, detail) VALUES (?, ?, ?, ?, ?)`)
    .run(makeId(), userId, type, title, detail);
}

export function createNotification(db, userId, title, body, type = 'system') {
  const preferences = db.prepare('SELECT safety_notifications FROM user_profiles WHERE user_id = ?').get(userId);
  if (preferences && preferences.safety_notifications === 0) return null;
  db.prepare(`INSERT INTO notifications (id, user_id, title, body, type) VALUES (?, ?, ?, ?, ?)`)
    .run(makeId(), userId, title, body, type);
  return true;
}
