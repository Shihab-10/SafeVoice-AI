import jwt from 'jsonwebtoken';
import { db } from '../db.js';
import { fail } from '../utils.js';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = req.cookies?.safevoice_session || (header.startsWith('Bearer ') ? header.slice(7) : '');
  if (!token) return fail(res, 401, 'Please sign in to continue.', 'AUTH_REQUIRED');
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = db.prepare(`SELECT id, full_name, email, username, role, is_active, must_change_password FROM users WHERE id = ?`).get(payload.sub);
    if (!user || !user.is_active) return fail(res, 401, 'Your session is no longer valid. Please sign in again.', 'SESSION_INVALID');
    req.user = user;
    return next();
  } catch {
    return fail(res, 401, 'Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return fail(res, 403, 'You do not have permission to access this area.', 'FORBIDDEN');
    }
    return next();
  };
}
