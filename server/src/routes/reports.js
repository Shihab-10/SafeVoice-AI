import { Router } from 'express';
import multer from 'multer';
import { mkdirSync, unlinkSync, existsSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import { makeId, makeReportCode, ok, fail, cleanText, logActivity, createNotification, formatStatus } from '../utils.js';

// SAFEVOICE_PHASE4_MAP
import { MAP_SCHEMA, parseCell, storeCell } from '../services/risk-map.js';
db.exec(MAP_SCHEMA);
const router = Router();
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
const categories = new Set(['Street harassment', 'Verbal harassment', 'Unsafe transport', 'Stalking', 'Online harassment', 'Other safety concern']);
const removeFiles = (files = []) => files.forEach((file) => { try { if (existsSync(file.path)) unlinkSync(file.path); } catch {} });
const mapReport = (row) => ({
  id: row.id, category: row.category, area: row.area_label || 'Area not specified',
  date: row.created_at, status: formatStatus(row.status), anonymous: Boolean(row.is_anonymous),
  description: row.description, occurredAt: row.occurred_at,
});

router.get('/mine', (req, res) => {
  const rows = db.prepare(`SELECT id, category, area_label, created_at, status, is_anonymous, description, occurred_at
    FROM incident_reports WHERE owner_user_id = ? ORDER BY created_at DESC LIMIT 100`).all(req.user.id);
  return ok(res, rows.map(mapReport));
});

router.post('/', (req, res, next) => {
  upload.array('evidence', 3)(req, res, (error) => {
    if (error) return fail(res, error.code === 'LIMIT_FILE_SIZE' ? 413 : 400, error.message, 'UPLOAD_REJECTED');
    next();
  });
}, (req, res, next) => {
  const files = req.files || [];
  try {
    const category = cleanText(req.body?.category, 80);
    const description = cleanText(req.body?.description, 4000);
    const area = cleanText(req.body?.areaLabel, 120);
    const occurredAt = cleanText(req.body?.occurredAt, 40);
    const anonymous = String(req.body?.anonymous ?? 'true') === 'true';
    const consent = String(req.body?.consent ?? 'false') === 'true';
    if (!categories.has(category)) { removeFiles(files); return fail(res, 400, 'Choose a valid incident category.', 'INVALID_CATEGORY'); }
    if (description.length < 10) { removeFiles(files); return fail(res, 400, 'Please provide at least 10 characters describing the incident.', 'DESCRIPTION_TOO_SHORT'); }
    if (!consent) { removeFiles(files); return fail(res, 400, 'Please confirm the report privacy and safety notice.', 'CONSENT_REQUIRED'); }
    if (occurredAt && Number.isNaN(Date.parse(occurredAt))) { removeFiles(files); return fail(res, 400, 'The approximate incident date is invalid.', 'INVALID_DATE'); }

    let mapCell;
    try { mapCell = parseCell(req.body?.mapCellY, req.body?.mapCellX); }
    catch { removeFiles(files); return fail(res, 400, 'Choose a valid approximate map area.', 'INVALID_MAP_AREA'); }
    const id = makeReportCode();
    const insert = db.transaction(() => {
      db.prepare(`INSERT INTO incident_reports (id, owner_user_id, is_anonymous, category, description, occurred_at, area_label)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(id, req.user.id, anonymous ? 1 : 0, category, description, occurredAt || null, area || null);
      storeCell(db, id, mapCell);
      const addMedia = db.prepare(`INSERT INTO report_media (id, report_id, storage_path, original_name, media_type, size_bytes)
        VALUES (?, ?, ?, ?, ?, ?)`);
      files.forEach((file) => addMedia.run(makeId(), id, file.path, basename(file.originalname).slice(0, 180), file.mimetype, file.size));
      logActivity(db, req.user.id, 'report_submitted', 'Incident report submitted', `${category} · ${area || 'Area not specified'}`);
      createNotification(db, req.user.id, 'Report received', `Your report ${id} has been securely saved. You can review its status in Activity.`, 'report');
    });
    insert();
    const row = db.prepare('SELECT id, category, area_label, created_at, status, is_anonymous, description, occurred_at FROM incident_reports WHERE id = ?').get(id);
    return ok(res, mapReport(row), 201);
  } catch (error) { removeFiles(files); return next(error); }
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
