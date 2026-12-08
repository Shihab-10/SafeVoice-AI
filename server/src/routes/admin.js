import { Router } from 'express';
import { db } from '../db.js';
import { ok, fail, makeId } from '../utils.js';
import { logActivity, createNotification } from '../utils.js';
import { requireRole } from '../middleware/auth.js';
import {
  getAdminAnalytics,
  getAdminOverview,
  listAdminAuditLogs,
  listAdminEmergencyAlerts,
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
  writeAdminAudit,
} from '../services/admin.js';

const router = Router();
const adminOnly = requireRole('admin');

function handleServiceError(res, error) {
  if (error?.status) return fail(res, error.status, error.message, error.code || 'ADMIN_REQUEST_FAILED');
  throw error;
}

router.get('/overview', (_req, res) => ok(res, getAdminOverview(db)));
router.get('/analytics', (_req, res) => ok(res, getAdminAnalytics(db)));

router.get('/reports', (req, res) => {
  const status = String(req.query.status || 'all');
  const valid = new Set(['all', 'submitted', 'under_review', 'verified', 'closed', 'rejected']);
  if (!valid.has(status)) return fail(res, 400, 'Invalid report status filter.', 'INVALID_FILTER');
  const where = status === 'all' ? '' : 'WHERE r.status = ?';
  const rows = db.prepare(`SELECT r.id, r.category, r.area_label, r.description, r.occurred_at, r.is_anonymous,
      r.status, r.created_at, CASE WHEN r.is_anonymous = 1 THEN NULL ELSE u.full_name END AS reporter_name
    FROM incident_reports r LEFT JOIN users u ON u.id = r.owner_user_id ${where}
    ORDER BY r.created_at DESC LIMIT 200`).all(...(status === 'all' ? [] : [status]));
  const counts = db.prepare(`SELECT COUNT(*) AS total,
    SUM(CASE WHEN status IN ('submitted','under_review') THEN 1 ELSE 0 END) AS pending,
    SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified
    FROM incident_reports`).get();
  const activeUsers = db.prepare('SELECT COUNT(*) AS count FROM users WHERE is_active = 1').get().count;
  return ok(res, {
    stats: { totalReports: counts.total || 0, pendingReports: counts.pending || 0, verifiedReports: counts.verified || 0, activeUsers },
    reports: rows.map((row) => ({
      id: row.id, category: row.category, area: row.area_label || 'Area not specified',
      description: row.description, occurredAt: row.occurred_at, anonymous: Boolean(row.is_anonymous),
      reporterName: row.reporter_name, status: row.status, createdAt: row.created_at,
    })),
  });
});

router.patch('/reports/:reportId/status', (req, res) => {
  const status = String(req.body?.status || '');
  const note = String(req.body?.note || '').trim().slice(0, 1000);
  if (!['under_review', 'verified', 'closed', 'rejected'].includes(status)) return fail(res, 400, 'Choose a valid review status.', 'INVALID_STATUS');
  const report = db.prepare('SELECT id, owner_user_id, category, status FROM incident_reports WHERE id = ?').get(req.params.reportId);
  if (!report) return fail(res, 404, 'Report not found.', 'REPORT_NOT_FOUND');
  if (report.status === status) return ok(res, { id: report.id, status });
  const update = db.transaction(() => {
    db.prepare('UPDATE incident_reports SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, report.id);
    db.prepare('INSERT INTO admin_reviews (id, report_id, reviewer_user_id, decision, note) VALUES (?, ?, ?, ?, ?)')
      .run(makeId(), report.id, req.user.id, status, note || null);
    writeAdminAudit(db, req.user.id, 'report.status_changed', 'incident_report', report.id, { previousStatus: report.status, status });
    if (report.owner_user_id) {
      createNotification(db, report.owner_user_id, 'Report status updated', `Your ${report.category.toLowerCase()} report is now ${status.replaceAll('_', ' ')}.`, 'report');
      logActivity(db, report.owner_user_id, 'report_status_updated', 'Report status updated', `${report.id} · ${status.replaceAll('_', ' ')}`);
    }
  });
  update();
  return ok(res, { id: report.id, status });
});

router.get('/users', adminOnly, (req, res) => {
  const status = String(req.query.status || 'all');
  const role = String(req.query.role || 'all');
  if (!['all', 'active', 'suspended'].includes(status)) return fail(res, 400, 'Invalid account status filter.', 'INVALID_FILTER');
  if (!['all', 'user', 'reviewer', 'admin'].includes(role)) return fail(res, 400, 'Invalid role filter.', 'INVALID_FILTER');
  return ok(res, listAdminUsers(db, { query: req.query.q, status, role, limit: req.query.limit }));
});

router.patch('/users/:userId/status', adminOnly, (req, res) => {
  try { return ok(res, updateAdminUserStatus(db, req.user.id, req.params.userId, req.body?.active)); }
  catch (error) { return handleServiceError(res, error); }
});

router.patch('/users/:userId/role', adminOnly, (req, res) => {
  try { return ok(res, updateAdminUserRole(db, req.user.id, req.params.userId, req.body?.role)); }
  catch (error) { return handleServiceError(res, error); }
});

router.get('/emergency-alerts', (_req, res) => ok(res, listAdminEmergencyAlerts(db, reqLimit(_req.query.limit))));
router.get('/audit-logs', adminOnly, (req, res) => ok(res, listAdminAuditLogs(db, reqLimit(req.query.limit))));

function reqLimit(value) {
  const parsed = Number.parseInt(String(value || ''), 10);
  return Number.isFinite(parsed) ? Math.min(200, Math.max(1, parsed)) : 50;
}

export default router;
