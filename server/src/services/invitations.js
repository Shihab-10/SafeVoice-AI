import { createHash, randomBytes } from 'node:crypto';

export function createInvitationToken() {
  return randomBytes(32).toString('base64url');
}

export function hashInvitationToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function isValidInvitationToken(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{40,60}$/.test(token);
}

export function invitationExpiry(days = 7, now = Date.now()) {
  return new Date(now + days * 24 * 60 * 60 * 1000).toISOString();
}
