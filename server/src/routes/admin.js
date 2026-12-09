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


const AI_REVIEW_CATEGORIES = new Set([
  'Harassment', 'Street harassment', 'Verbal harassment', 'Unsafe transport',
  'Stalking', 'Online harassment', 'Physical threat', 'Other safety concern',
]);
const AI_REVIEW_SEVERITIES = new Set(['Low', 'Moderate', 'Elevated', 'Critical', 'Unassessed']);

router.get('/ai-reviews', (req, res) => {
  const status = String(req.query.status || 'needs_review');
  const query = String(req.query.q || '').trim().slice(0, 80);
  const validStatuses = new Set(['needs_review', 'pending', 'in_review', 'reviewed', 'all']);
  if (!validStatuses.has(status)) return fail(res, 400, 'Invalid AI review filter.', 'INVALID_AI_REVIEW_FILTER');

  const where = [];
  const params = [];
  if (status === 'needs_review') where.push("r.ai_needs_review = 1 AND r.ai_review_status IN ('pending','in_review')");
  else if (status === 'pending') where.push("r.ai_review_status = 'pending'");
  else if (status === 'in_review') where.push("r.ai_review_status = 'in_review'");
  else if (status === 'reviewed') where.push("r.ai_review_status IN ('approved','corrected','rejected')");
  if (query) {
    where.push('(r.id LIKE ? OR r.predicted_category LIKE ? OR r.category LIKE ? OR r.area_label LIKE ? OR r.description LIKE ?)');
    const pattern = `%${query}%`;
    params.push(pattern, pattern, pattern, pattern, pattern);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const parsedLimit = Number.parseInt(String(req.query.limit || '100'), 10);
  const limit = Number.isFinite(parsedLimit) ? Math.min(200, Math.max(1, parsedLimit)) : 100;
  const rows = db.prepare(`SELECT r.id, r.category, r.user_category_hint, r.predicted_category, r.predicted_severity,
      r.ai_confidence_band, r.ai_explanation, r.ai_model, r.ai_status, r.ai_needs_review, r.ai_review_status,
      r.ai_review_reason, r.ai_reviewed_category, r.ai_reviewed_severity, r.ai_review_note, r.ai_reviewed_at,
      r.duplicate_of_report_id, r.moderation_flag, r.moderation_reason, r.area_label, r.description,
      r.is_anonymous, r.status, r.occurred_at, r.created_at,
      CASE WHEN r.is_anonymous = 1 THEN NULL ELSE u.full_name END AS reporter_name,
      (SELECT COUNT(*) FROM report_media m WHERE m.report_id = r.id) AS attachment_count
    FROM incident_reports r LEFT JOIN users u ON u.id = r.owner_user_id
    ${whereSql}
    ORDER BY r.ai_needs_review DESC,
      CASE r.predicted_severity WHEN 'Critical' THEN 0 WHEN 'Elevated' THEN 1 WHEN 'Unassessed' THEN 2 ELSE 3 END,
      r.created_at DESC
    LIMIT ?`).all(...params, limit);
  const counts = db.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN ai_review_status = 'pending' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN ai_needs_review = 1 AND ai_review_status IN ('pending','in_review') THEN 1 ELSE 0 END) AS needs_review,
      SUM(CASE WHEN predicted_severity IN ('Elevated','Critical') THEN 1 ELSE 0 END) AS high_severity,
      SUM(CASE WHEN duplicate_of_report_id IS NOT NULL THEN 1 ELSE 0 END) AS duplicates,
      SUM(CASE WHEN ai_review_status IN ('approved','corrected','rejected') THEN 1 ELSE 0 END) AS reviewed,
      SUM(CASE WHEN ai_status <> 'completed' THEN 1 ELSE 0 END) AS unavailable
    FROM incident_reports`).get();
  return ok(res, {
    stats: {
      total: counts.total || 0,
      pending: counts.pending || 0,
      needsReview: counts.needs_review || 0,
      highSeverity: counts.high_severity || 0,
      duplicates: counts.duplicates || 0,
      reviewed: counts.reviewed || 0,
      unavailable: counts.unavailable || 0,
    },
    reports: rows.map((row) => ({
      id: row.id,
      category: row.category,
      userCategoryHint: row.user_category_hint || null,
      predictedCategory: row.predicted_category || null,
      predictedSeverity: row.predicted_severity || null,
      confidenceBand: row.ai_confidence_band || null,
      aiExplanation: row.ai_explanation || '',
      aiModel: row.ai_model || null,
      classificationStatus: row.ai_status || 'unavailable',
      needsReview: Boolean(row.ai_needs_review),
      reviewStatus: row.ai_review_status || 'pending',
      reviewReason: row.ai_review_reason || null,
      reviewedCategory: row.ai_reviewed_category || null,
      reviewedSeverity: row.ai_reviewed_severity || null,
      reviewNote: row.ai_review_note || null,
      reviewedAt: row.ai_reviewed_at || null,
      duplicateFlag: Boolean(row.duplicate_of_report_id),
      duplicateOf: row.duplicate_of_report_id || null,
      moderationFlag: Boolean(row.moderation_flag),
      moderationReason: row.moderation_reason || null,
      area: row.area_label || 'Area not specified',
      description: row.description,
      anonymous: Boolean(row.is_anonymous),
      reporterName: row.reporter_name,
      status: row.status,
      occurredAt: row.occurred_at,
      createdAt: row.created_at,
      attachmentCount: row.attachment_count || 0,
    })),
  });
});

router.patch('/ai-reviews/:reportId', (req, res) => {
  const action = String(req.body?.action || '');
  const note = String(req.body?.note || '').trim().slice(0, 500);
  const correctedCategory = String(req.body?.correctedCategory || '').trim();
  const correctedSeverity = String(req.body?.correctedSeverity || '').trim();
  if (!['approve', 'correct', 'send_to_review', 'reject'].includes(action)) {
    return fail(res, 400, 'Choose a valid review action.', 'INVALID_REVIEW_ACTION');
  }
  if (action === 'correct' && (!AI_REVIEW_CATEGORIES.has(correctedCategory) || !AI_REVIEW_SEVERITIES.has(correctedSeverity))) {
    return fail(res, 400, 'Choose a valid corrected incident category and severity.', 'INVALID_CORRECTION');
  }
  if (['correct', 'reject'].includes(action) && note.length < 5) {
    return fail(res, 400, 'Add a short review note explaining this decision.', 'REVIEW_NOTE_REQUIRED');
  }

  const report = db.prepare(`SELECT id, owner_user_id, category, predicted_category, predicted_severity,
      ai_review_status, ai_needs_review, status
    FROM incident_reports WHERE id = ?`).get(req.params.reportId);
  if (!report) return fail(res, 404, 'Incident report not found.', 'REPORT_NOT_FOUND');
  if (['approved', 'corrected', 'rejected'].includes(report.ai_review_status) && action !== 'send_to_review') {
    return fail(res, 409, 'This report has already been reviewed. Refresh the queue before making another decision.', 'REPORT_ALREADY_REVIEWED');
  }
  if (action === 'approve' && (!AI_REVIEW_CATEGORIES.has(report.predicted_category || '') || !AI_REVIEW_SEVERITIES.has(report.predicted_severity || '') || report.predicted_severity === 'Unassessed')) {
    return fail(res, 400, 'This report has no usable AI prediction. Use Save correction to enter a category and severity.', 'PREDICTION_NOT_APPROVABLE');
  }

  const finalCategory = action === 'correct' ? correctedCategory : (report.predicted_category || report.category);
  const finalSeverity = action === 'correct' ? correctedSeverity : report.predicted_severity;
  const nextStatus = action === 'send_to_review' ? 'under_review' : action === 'reject' ? 'rejected' : 'verified';
  const nextReviewStatus = action === 'send_to_review' ? 'in_review' : action === 'reject' ? 'rejected' : action === 'correct' ? 'corrected' : 'approved';
  const reviewerCategory = action === 'send_to_review' || action === 'reject' ? null : finalCategory;
  const reviewerSeverity = action === 'send_to_review' || action === 'reject' ? null : finalSeverity;

  const update = db.transaction(() => {
    db.prepare(`UPDATE incident_reports
      SET category = CASE WHEN ? IN ('approve','correct') THEN ? ELSE category END,
          status = ?, ai_review_status = ?, ai_needs_review = ?,
          ai_reviewed_category = COALESCE(?, ai_reviewed_category),
          ai_reviewed_severity = COALESCE(?, ai_reviewed_severity),
          ai_review_note = ?, ai_reviewed_at = CASE WHEN ? = 'send_to_review' THEN ai_reviewed_at ELSE CURRENT_TIMESTAMP END,
          ai_reviewer_user_id = CASE WHEN ? = 'send_to_review' THEN ai_reviewer_user_id ELSE ? END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`).run(
        action, finalCategory, nextStatus, nextReviewStatus, action === 'send_to_review' ? 1 : 0,
        reviewerCategory, reviewerSeverity, note || null, action, action, req.user.id, report.id,
      );
    db.prepare('INSERT INTO admin_reviews (id, report_id, reviewer_user_id, decision, note) VALUES (?, ?, ?, ?, ?)')
      .run(makeId(), report.id, req.user.id, `ai_${action}`, note || null);
    writeAdminAudit(db, req.user.id, `ai_classification.${action}`, 'incident_report', report.id, {
      predictedCategory: report.predicted_category || null,
      predictedSeverity: report.predicted_severity || null,
      finalCategory: reviewerCategory,
      finalSeverity: reviewerSeverity,
      reviewStatus: nextReviewStatus,
    });
    if (report.owner_user_id) {
      const body = action === 'send_to_review'
        ? `Your report ${report.id} has been sent for additional review.`
        : action === 'reject'
          ? `An administrator updated the review status of report ${report.id}. Please check your report history.`
          : `Your report ${report.id} has been reviewed. Current classification: ${finalCategory} · ${finalSeverity}.`;
      createNotification(db, report.owner_user_id, 'Report review updated', body, 'report');
      logActivity(db, report.owner_user_id, 'report_review_updated', 'Report review updated', `${report.id} · ${nextReviewStatus}`);
    }
  });
  update();
  return ok(res, {
    id: report.id,
    action,
    status: nextStatus,
    reviewStatus: nextReviewStatus,
    reviewedCategory: reviewerCategory,
    reviewedSeverity: reviewerSeverity,
  });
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
