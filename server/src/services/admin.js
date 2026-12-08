import { makeId } from '../utils.js';

function domainError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

export function writeAdminAudit(database, actorUserId, action, targetType, targetId = null, metadata = {}) {
  database.prepare(`INSERT INTO admin_audit_logs
    (id, actor_user_id, action, target_type, target_id, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run(makeId(), actorUserId, action, targetType, targetId, JSON.stringify(metadata || {}));
}

export function getAdminOverview(database) {
  const users = database.prepare(`SELECT
    COUNT(*) AS total,
    SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active,
    SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS suspended,
    SUM(CASE WHEN role = 'admin' AND is_active = 1 THEN 1 ELSE 0 END) AS admins,
    SUM(CASE WHEN created_at >= datetime('now', '-7 days') THEN 1 ELSE 0 END) AS newLast7Days
    FROM users`).get();
  const reports = database.prepare(`SELECT
    COUNT(*) AS total,
    SUM(CASE WHEN status IN ('submitted','under_review') THEN 1 ELSE 0 END) AS pending,
    SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified
    FROM incident_reports`).get();
  const journeys = database.prepare(`SELECT
    SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
    SUM(CASE WHEN status = 'needs_attention' THEN 1 ELSE 0 END) AS needsAttention
    FROM journey_sessions`).get();
  const emergencies = database.prepare(`SELECT COUNT(*) AS active FROM emergency_alerts WHERE event_status = 'active'`).get();
  return {
    users: {
      total: users.total || 0,
      active: users.active || 0,
      suspended: users.suspended || 0,
      admins: users.admins || 0,
      newLast7Days: users.newLast7Days || 0,
    },
    reports: {
      total: reports.total || 0,
      pending: reports.pending || 0,
      verified: reports.verified || 0,
    },
    journeys: { active: journeys.active || 0, needsAttention: journeys.needsAttention || 0 },
    emergencies: { active: emergencies.active || 0 },
  };
}

export function getAdminAnalytics(database) {
  const trendRows = database.prepare(`SELECT date(created_at) AS day, COUNT(*) AS count
    FROM incident_reports
    WHERE date(created_at) >= date('now', '-6 days')
    GROUP BY date(created_at) ORDER BY day`).all();
  const trendMap = new Map(trendRows.map((row) => [row.day, row.count]));
  const reportTrend = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - (6 - index));
    const day = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    return { day, count: trendMap.get(day) || 0 };
  });
  const categories = database.prepare(`SELECT category, COUNT(*) AS count
    FROM incident_reports GROUP BY category ORDER BY count DESC, category ASC LIMIT 8`).all();
  const journeyStats = database.prepare(`SELECT status, COUNT(*) AS count FROM journey_sessions GROUP BY status ORDER BY count DESC`).all();
  return {
    reportTrend,
    reportCategories: categories.map((row) => ({ category: row.category, count: row.count })),
    journeysByStatus: journeyStats.map((row) => ({ status: row.status, count: row.count })),
  };
}

export function listAdminUsers(database, { query = '', status = 'all', role = 'all', limit = 50 } = {}) {
  const where = [];
  const params = [];
  const safeQuery = String(query).trim().slice(0, 80);
  if (safeQuery) {
    where.push('(u.full_name LIKE ? OR u.email LIKE ?)');
    params.push(`%${safeQuery}%`, `%${safeQuery}%`);
  }
  if (status === 'active') where.push('u.is_active = 1');
  else if (status === 'suspended') where.push('u.is_active = 0');
  if (['user', 'reviewer', 'admin'].includes(role)) {
    where.push('u.role = ?');
    params.push(role);
  }
  const safeLimit = Math.min(100, Math.max(1, Number.isInteger(Number(limit)) ? Number(limit) : 50));
  const rows = database.prepare(`SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.created_at
    FROM users u ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY u.created_at DESC LIMIT ?`).all(...params, safeLimit);
  return rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    active: Boolean(row.is_active),
    createdAt: row.created_at,
  }));
}

export function updateAdminUserStatus(database, actorUserId, targetUserId, active) {
  if (typeof active !== 'boolean') throw domainError(400, 'INVALID_STATUS', 'Choose a valid account status.');
  if (actorUserId === targetUserId) throw domainError(400, 'SELF_ACCOUNT_CHANGE', 'You cannot change your own account status from this screen.');
  const target = database.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(targetUserId);
  if (!target) throw domainError(404, 'USER_NOT_FOUND', 'User not found.');
  if (Boolean(target.is_active) === active) return { id: target.id, active };
  if (!active && target.role === 'admin' && target.is_active) {
    const count = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1").get().count;
    if (count <= 1) throw domainError(409, 'LAST_ACTIVE_ADMIN', 'The last active administrator cannot be suspended.');
  }
  const update = database.transaction(() => {
    database.prepare('UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(active ? 1 : 0, target.id);
    writeAdminAudit(database, actorUserId, active ? 'user.reactivated' : 'user.suspended', 'user', target.id, { previousActive: Boolean(target.is_active), active });
  });
  update();
  return { id: target.id, active };
}

export function updateAdminUserRole(database, actorUserId, targetUserId, role) {
  if (!['user', 'reviewer', 'admin'].includes(role)) throw domainError(400, 'INVALID_ROLE', 'Choose a valid account role.');
  if (actorUserId === targetUserId) throw domainError(400, 'SELF_ROLE_CHANGE', 'You cannot change your own role.');
  const target = database.prepare('SELECT id, role, is_active FROM users WHERE id = ?').get(targetUserId);
  if (!target) throw domainError(404, 'USER_NOT_FOUND', 'User not found.');
  if (target.role === role) return { id: target.id, role };
  if (target.role === 'admin' && role !== 'admin' && target.is_active) {
    const count = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1").get().count;
    if (count <= 1) throw domainError(409, 'LAST_ACTIVE_ADMIN', 'The last active administrator cannot be demoted.');
  }
  const update = database.transaction(() => {
    database.prepare('UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(role, target.id);
    writeAdminAudit(database, actorUserId, 'user.role_changed', 'user', target.id, { previousRole: target.role, role });
  });
  update();
  return { id: target.id, role };
}

export function listAdminEmergencyAlerts(database, limit = 50) {
  const safeLimit = Math.min(100, Math.max(1, Number.isInteger(Number(limit)) ? Number(limit) : 50));
  return database.prepare(`SELECT e.id, e.alert_type, e.event_status, e.delivery_status, e.delivery_channel,
      e.location_included, e.created_at, e.resolved_at, u.full_name AS user_name,
      (SELECT COUNT(*) FROM emergency_alert_recipients r WHERE r.alert_id = e.id) AS recipient_count
    FROM emergency_alerts e JOIN users u ON u.id = e.user_id
    ORDER BY CASE e.event_status WHEN 'active' THEN 0 ELSE 1 END, e.created_at DESC LIMIT ?`).all(safeLimit)
    .map((row) => ({
      id: row.id,
      alertType: row.alert_type,
      eventStatus: row.event_status,
      deliveryStatus: row.delivery_status,
      deliveryChannel: row.delivery_channel,
      locationIncluded: Boolean(row.location_included),
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
      userName: row.user_name,
      recipientCount: row.recipient_count,
    }));
}

export function listAdminAuditLogs(database, limit = 100) {
  const safeLimit = Math.min(200, Math.max(1, Number.isInteger(Number(limit)) ? Number(limit) : 100));
  return database.prepare(`SELECT a.id, a.action, a.target_type, a.target_id, a.metadata_json, a.created_at,
      u.full_name AS actor_name, u.email AS actor_email
    FROM admin_audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
    ORDER BY a.created_at DESC LIMIT ?`).all(safeLimit).map((row) => {
      let metadata = {};
      try { metadata = JSON.parse(row.metadata_json || '{}'); } catch { metadata = {}; }
      return {
        id: row.id,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        metadata,
        createdAt: row.created_at,
        actorName: row.actor_name || 'Former administrator',
        actorEmail: row.actor_email || '',
      };
    });
}
