import { Router } from 'express';
import { db } from '../db.js';
import { ok, fail } from '../utils.js';

const router = Router();
router.get('/', (req, res) => {
  const rows = db.prepare(`SELECT id, title, body, type, read_at, created_at FROM notifications
    WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`).all(req.user.id);
  return ok(res, rows.map((row) => ({
    id: row.id, title: row.title, body: row.body, type: row.type,
    read: Boolean(row.read_at), createdAt: row.created_at,
  })));
});
router.patch('/:notificationId/read', (req, res) => {
  const result = db.prepare(`UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`)
    .run(req.params.notificationId, req.user.id);
  if (!result.changes) return fail(res, 404, 'Notification not found.', 'NOTIFICATION_NOT_FOUND');
  return ok(res, { read: true });
});
router.post('/read-all', (req, res) => {
  db.prepare(`UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND read_at IS NULL`).run(req.user.id);
  return ok(res, { read: true });
});
export default router;
