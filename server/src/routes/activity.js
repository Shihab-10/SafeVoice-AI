import { Router } from 'express';
import { db } from '../db.js';
import { ok } from '../utils.js';

const router = Router();
router.get('/', (req, res) => {
  const rows = db.prepare(`SELECT id, activity_type, title, detail, created_at
    FROM activity_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`).all(req.user.id);
  return ok(res, rows.map((row) => ({
    id: row.id, type: row.activity_type, title: row.title, detail: row.detail || '', createdAt: row.created_at,
  })));
});
export default router;
