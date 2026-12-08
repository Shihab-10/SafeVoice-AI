import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../db.js';
import { makeId, ok, fail, cleanText, toPublicUser, logActivity, createNotification } from '../utils.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const profileFor = (userId) => db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(userId) || {};
const COOKIE_NAME = 'safevoice_session';
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.COOKIE_SAME_SITE || 'lax', path: '/', maxAge: Number(process.env.JWT_COOKIE_MAX_AGE_MS || 604800000) });
const issueToken = (user) => jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

router.post('/register', async (req, res, next) => {
  try {
    const fullName = cleanText(req.body?.fullName, 80);
    const email = cleanText(req.body?.email, 254).toLowerCase();
    const password = String(req.body?.password || '');
    if (fullName.length < 2) return fail(res, 400, 'Please enter your full name.', 'INVALID_NAME');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Please enter a valid email address.', 'INVALID_EMAIL');
    if (password.length < 8 || password.length > 128) return fail(res, 400, 'Password must be between 8 and 128 characters.', 'INVALID_PASSWORD');

    const existing = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(email);
    if (existing) return fail(res, 409, 'An account with this email already exists. Please sign in instead.', 'EMAIL_EXISTS');

    const id = makeId();
    const passwordHash = await bcrypt.hash(password, 12);
    const create = db.transaction(() => {
      db.prepare('INSERT INTO users (id, full_name, email, password_hash) VALUES (?, ?, ?, ?)').run(id, fullName, email, passwordHash);
      db.prepare('INSERT INTO user_profiles (user_id) VALUES (?)').run(id);
      logActivity(db, id, 'account_created', 'SafeVoice account created', 'Your private safety space is ready.');
      createNotification(db, id, 'Welcome to SafeVoice', 'Your account has been created. Review your privacy and trusted-contact settings.', 'welcome');
    });
    create();
    const user = db.prepare('SELECT id, full_name, email, role FROM users WHERE id = ?').get(id);
    res.cookie(COOKIE_NAME, issueToken(user), cookieOptions());
    return ok(res, { user: toPublicUser(user, profileFor(id)) }, 201);
  } catch (error) {
    if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE') return fail(res, 409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    return next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = cleanText(req.body?.email, 254).toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) return fail(res, 400, 'Enter your email and password.', 'MISSING_CREDENTIALS');
    const user = db.prepare('SELECT id, full_name, email, password_hash, role, is_active FROM users WHERE email = ? COLLATE NOCASE').get(email);
    if (!user || !user.is_active || user.role !== 'user' || !(await bcrypt.compare(password, user.password_hash))) {
      return fail(res, 401, 'Email or password is incorrect. Administrator accounts must use the Admin Portal.', 'INVALID_CREDENTIALS');
    }
    res.cookie(COOKIE_NAME, issueToken(user), cookieOptions());
    return ok(res, { user: toPublicUser(user, profileFor(user.id)) });
  } catch (error) { return next(error); }
});

router.post('/admin-login', async (req, res, next) => {
  try {
    const identifier = cleanText(req.body?.username, 254);
    const password = String(req.body?.password || '');
    if (!identifier || !password) return fail(res, 400, 'Enter your admin username and password.', 'MISSING_CREDENTIALS');
    const user = db.prepare(`
      SELECT id, full_name, email, username, password_hash, role, is_active, must_change_password
      FROM users
      WHERE (username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE)
        AND role IN ('admin', 'reviewer')
      LIMIT 1
    `).get(identifier, identifier);
    if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) {
      return fail(res, 401, 'Admin username or password is incorrect.', 'INVALID_CREDENTIALS');
    }
    res.cookie(COOKIE_NAME, issueToken(user), cookieOptions());
    return ok(res, { user: toPublicUser(user, profileFor(user.id)) });
  } catch (error) { return next(error); }
});

router.post('/change-initial-password', requireAuth, async (req, res, next) => {
  try {
    if (!['admin', 'reviewer'].includes(req.user.role) || !req.user.must_change_password) {
      return fail(res, 403, 'A first-time administrator password change is not required for this account.', 'PASSWORD_CHANGE_NOT_REQUIRED');
    }
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 12 || newPassword.length > 128) {
      return fail(res, 400, 'Your new password must be between 12 and 128 characters.', 'INVALID_PASSWORD');
    }
    const account = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!account || !(await bcrypt.compare(currentPassword, account.password_hash))) {
      return fail(res, 401, 'Your temporary password is incorrect.', 'INVALID_CREDENTIALS');
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .run(passwordHash, req.user.id);
    const updated = db.prepare('SELECT id, full_name, email, username, role, must_change_password FROM users WHERE id = ?').get(req.user.id);
    return ok(res, { user: toPublicUser(updated, profileFor(req.user.id)) });
  } catch (error) { return next(error); }
});

router.get('/me', requireAuth, (req, res) => ok(res, { user: toPublicUser(req.user, profileFor(req.user.id)) }));

router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.COOKIE_SAME_SITE || 'lax', path: '/' });
  return ok(res, { signedOut: true });
});

export default router;
