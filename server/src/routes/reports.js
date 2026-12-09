import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { mkdirSync, unlinkSync, existsSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { db } from '../db.js';
import { makeId, makeReportCode, ok, fail, cleanText, logActivity, createNotification, formatStatus } from '../utils.js';
import { MAP_SCHEMA, parseCell, storeCell } from '../services/risk-map.js';
import { INCIDENT_CATEGORIES, buildFallbackActionPlan, classifyIncident, normalizeIncidentDescription } from '../services/incident-classifier.js';

db.exec(MAP_SCHEMA);
const router = Router();
const reportLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { success: false, error: { message: 'You have submitted several reports recently. Please wait before submitting another.', code: 'REPORT_RATE_LIMIT' } } });
const projectRoot = resolve(process.cwd());
const uploadDir = resolve(projectRoot, process.env.UPLOAD_DIR || 'server/storage/uploads');
mkdirSync(uploadDir, { recursive: true });
const maxFileBytes = Number(process.env.MAX_UPLOAD_MB || 8) * 1024 * 1024;
const allowedExtensions = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => cb(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
});
const upload = multer({
  storage,
  limits: { fileSize: maxFileBytes, files: 3 },
  fileFilter: (_req, file, cb) => {
    const expectedMime = allowedExtensions[extname(file.originalname).toLowerCase()];
    if (expectedMime && expectedMime === file.mimetype) return cb(null, true);
    return cb(new Error('Only matching JPG, PNG, WEBP images and PDF files are accepted.'));
  },
});
const removeFiles = (files = []) => files.forEach((file) => { try { if (existsSync(file.path)) unlinkSync(file.path); } catch {} });

const reportColumns = `
  id, category, user_category_hint, area_label, created_at, status, is_anonymous, description, occurred_at,
  predicted_category, predicted_severity, ai_confidence_band, ai_explanation, ai_model, ai_status,
  ai_needs_review, ai_review_status, ai_review_reason, ai_reviewed_category, ai_reviewed_severity,
  ai_review_note, ai_reviewed_at, duplicate_of_report_id, moderation_flag, moderation_reason,
  ai_safety_summary, ai_recommended_actions_json, ai_action_plan_status
`;

const mapReport = (row) => ({
  id: row.id,
  category: row.category,
  userCategoryHint: row.user_category_hint || null,
  area: row.area_label || 'Area not specified',
  date: row.created_at,
  createdAt: row.created_at,
  status: formatStatus(row.status),
  anonymous: Boolean(row.is_anonymous),
  description: row.description,
  occurredAt: row.occurred_at,
  predictedCategory: row.predicted_category || null,
  predictedSeverity: row.predicted_severity || null,
  confidenceBand: row.ai_confidence_band || null,
  aiExplanation: row.ai_explanation || null,
  safetySummary: row.ai_safety_summary || null,
  recommendedActions: parseRecommendedActions(row.ai_recommended_actions_json),
  actionPlanStatus: row.ai_action_plan_status || 'fallback',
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
  moderationFlag: Boolean(row.moderation_flag),
  moderationReason: row.moderation_reason || null,
});

function parseRecommendedActions(value) {
  try {
    const parsed = JSON.parse(String(value || '[]'));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.title === 'string' && typeof item.detail === 'string')
      .slice(0, 4)
      .map((item) => ({
        title: item.title.slice(0, 90),
        detail: item.detail.slice(0, 260),
        priority: ['now', 'soon', 'optional'].includes(item.priority) ? item.priority : 'soon',
      }));
  } catch {
    return [];
  }
}

function hashDescription(description) {
  const normalized = normalizeIncidentDescription(description).toLocaleLowerCase().replace(/\s+/g, ' ');
  return createHash('sha256').update(normalized).digest('hex');
}

function detectSpam(description) {
  const links = description.match(/https?:\/\/\S+/gi) || [];
  if (/(.)\1{18,}/u.test(description)) return 'Repeated-character spam pattern detected.';
  if (links.length >= 4) return 'Multiple external links detected.';
  if (/\b(?:casino bonus|buy followers|crypto giveaway|click here to claim|free prize claim)\b/i.test(description)) {
    return 'A common unsolicited promotion pattern was detected.';
  }
  return '';
}

router.get('/mine', (req, res) => {
  const rows = db.prepare(`SELECT ${reportColumns}
    FROM incident_reports WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 100`).all(req.user.id);
  return ok(res, rows.map(mapReport));
});

router.post('/', reportLimiter, (req, res, next) => {
  upload.array('evidence', 3)(req, res, (error) => {
    if (error) return fail(res, error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, error.message, 'UPLOAD_REJECTED');
    next();
  });
}, async (req, res, next) => {
  const files = req.files || [];
  try {
    const categoryHint = cleanText(req.body?.categoryHint || req.body?.category, 80);
    const description = normalizeIncidentDescription(req.body?.description);
    const area = cleanText(req.body?.areaLabel, 120);
    const occurredAt = cleanText(req.body?.occurredAt, 40);
    const language = ['bn', 'en', 'mixed'].includes(String(req.body?.language)) ? String(req.body.language) : 'mixed';
    const anonymous = String(req.body?.anonymous ?? 'true') === 'true';
    const consent = String(req.body?.consent ?? 'false') === 'true';

    if (categoryHint && !INCIDENT_CATEGORIES.includes(categoryHint)) {
      removeFiles(files);
      return fail(res, 400, 'Choose a valid optional category hint.', 'INVALID_CATEGORY_HINT');
    }
    if (description.length < 10) {
      removeFiles(files);
      return fail(res, 400, 'Please provide at least 10 characters describing the incident.', 'DESCRIPTION_TOO_SHORT');
    }
    if (!consent) {
      removeFiles(files);
      return fail(res, 400, 'Please confirm that you consent to AI analysis and the report privacy notice.', 'CONSENT_REQUIRED');
    }
    if (occurredAt && Number.isNaN(Date.parse(occurredAt))) {
      removeFiles(files);
      return fail(res, 400, 'The approximate incident date is invalid.', 'INVALID_DATE');
    }

    let mapCell;
    try { mapCell = parseCell(req.body?.mapCellY, req.body?.mapCellX); }
    catch { removeFiles(files); return fail(res, 400, 'Choose a valid approximate map area.', 'INVALID_MAP_AREA'); }

    let classification = null;
    let classificationStatus = 'unavailable';
    try {
      classification = await classifyIncident({ description, categoryHint, language });
      classificationStatus = 'completed';
    } catch (error) {
      // A report must not be lost because an external AI provider is unavailable.
      // It is saved as unclassified and clearly queued for administrator review.
      console.warn('[SafeVoice classification] AI unavailable:', JSON.stringify({
        code: String(error?.code || 'CLASSIFIER_ERROR'),
        status: Number(error?.status) || null,
        providerStatus: Number(error?.providerStatus) || null,
        primaryErrorCode: String(error?.primaryErrorCode || ''),
      }));
    }

    const actionPlan = classification?.recommendedActions?.length
      ? {
          safetySummary: classification.safetySummary,
          recommendedActions: classification.recommendedActions,
          status: 'ai',
        }
      : {
          ...buildFallbackActionPlan(language, description),
          status: 'fallback',
        };

    const descriptionHash = hashDescription(description);
    const duplicate = db.prepare(`SELECT id FROM incident_reports
      WHERE owner_user_id = ? AND description_hash = ?
        AND datetime(created_at) >= datetime('now', '-30 days')
      ORDER BY created_at DESC LIMIT 1`).get(req.user.id, descriptionHash);
    const moderationReason = detectSpam(description);
    const moderationFlag = Boolean(moderationReason);
    const reviewReasons = [
      classification?.reviewReason,
      duplicate ? `This report closely matches recent report ${duplicate.id} from the same account.` : '',
      moderationReason,
      classificationStatus !== 'completed' ? 'AI classification was unavailable; manual classification is required.' : '',
    ].filter(Boolean);
    const needsReview = Boolean(classification?.needsReview || duplicate || moderationFlag || classificationStatus !== 'completed');
    const predictedCategory = classification?.predictedCategory || null;
    const predictedSeverity = classification?.predictedSeverity || null;
    const category = predictedCategory || categoryHint || 'Other safety concern';
    const id = makeReportCode();

    const insert = db.transaction(() => {
      db.prepare(`INSERT INTO incident_reports (
        id, owner_user_id, is_anonymous, category, user_category_hint, description, occurred_at, area_label,
        predicted_category, predicted_severity, ai_confidence_band, ai_explanation, ai_model, ai_status,
        ai_needs_review, ai_review_status, ai_review_reason, description_hash, duplicate_of_report_id,
        moderation_flag, moderation_reason, ai_safety_summary, ai_recommended_actions_json, ai_action_plan_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          id, req.user.id, anonymous ? 1 : 0, category, categoryHint || null, description,
          occurredAt || null, area || null, predictedCategory, predictedSeverity,
          classification?.confidenceBand || null,
          classification?.explanation || 'AI classification could not be completed. This report has been saved for administrator review.',
          classification?.model || null, classificationStatus, needsReview ? 1 : 0,
          reviewReasons.join(' '), descriptionHash, duplicate?.id || null, moderationFlag ? 1 : 0,
          moderationReason || null,
          actionPlan.safetySummary,
          JSON.stringify(actionPlan.recommendedActions),
          actionPlan.status,
        );
      storeCell(db, id, mapCell);
      const addMedia = db.prepare(`INSERT INTO report_media (id, report_id, storage_path, original_name, media_type, size_bytes)
        VALUES (?, ?, ?, ?, ?, ?)`);
      files.forEach((file) => addMedia.run(makeId(), id, file.path, basename(file.originalname).slice(0, 180), file.mimetype, file.size));
      logActivity(db, req.user.id, 'report_submitted', 'Incident report submitted', `${category} · ${area || 'Area not specified'}`);
      const notificationBody = classificationStatus === 'completed'
        ? `Your report ${id} was saved. AI advisory prediction: ${predictedCategory} · ${predictedSeverity}. This is not a verified finding.`
        : `Your report ${id} was saved. AI classification is unavailable, so it has been queued for administrator review.`;
      createNotification(db, req.user.id, 'Report received', notificationBody, 'report');
    });
    insert();

    const row = db.prepare(`SELECT ${reportColumns} FROM incident_reports WHERE id = ?`).get(id);
    return ok(res, mapReport(row), 201);
  } catch (error) {
    removeFiles(files);
    return next(error);
  }
});

router.get('/:reportId', (req, res) => {
  const row = db.prepare(`SELECT ${reportColumns},
      (SELECT COUNT(*) FROM report_media m WHERE m.report_id = incident_reports.id) AS media_count
    FROM incident_reports WHERE id = ? AND owner_user_id = ?`).get(req.params.reportId, req.user.id);
  if (!row) return fail(res, 404, 'Report not found in your account.', 'REPORT_NOT_FOUND');
  return ok(res, { ...mapReport(row), attachmentCount: row.media_count || 0 });
});

router.get('/:reportId/media/:mediaId', (req, res) => {
  const media = db.prepare(`SELECT m.storage_path, m.media_type, m.original_name, r.owner_user_id
    FROM report_media m JOIN incident_reports r ON r.id = m.report_id WHERE r.id = ? AND m.id = ?`)
    .get(req.params.reportId, req.params.mediaId);
  if (!media) return fail(res, 404, 'Attachment not found.', 'MEDIA_NOT_FOUND');
  const allowedOwner = media.owner_user_id === req.user.id;
  const allowedReviewer = ['admin', 'reviewer'].includes(req.user.role);
  if (!allowedOwner && !allowedReviewer) return fail(res, 403, 'You cannot access this attachment.', 'FORBIDDEN');
  return res.type(media.media_type).download(media.storage_path, media.original_name);
});

export default router;
