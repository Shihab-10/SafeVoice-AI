import { Router } from 'express';
import { db } from '../db.js';
import { makeId, ok, fail, cleanText, logActivity } from '../utils.js';
import { createInvitationToken, hashInvitationToken, invitationExpiry } from '../services/invitations.js';

const router = Router();

const mapContact = (row) => ({
  id: row.id,
  name: row.contact_name,
  relation: row.relationship_label || 'Trusted contact',
  method: row.contact_method,
  status: row.consent_status === 'accepted' ? 'Accepted' : row.consent_status === 'declined' ? 'Declined' : 'Pending',
  initials: row.contact_name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(),
  color: ['pink', 'sand', 'lilac'][row.contact_name.length % 3],
  consentStatus: row.consent_status,
  createdAt: row.created_at,
  inviteExpiresAt: row.invite_expires_at || null,
});

function makeInvitation() {
  const token = createInvitationToken();
  return { token, tokenHash: hashInvitationToken(token), expiresAt: invitationExpiry(7) };
}

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM trusted_contacts WHERE owner_user_id = ? ORDER BY created_at DESC').all(req.user.id);
  return ok(res, rows.map(mapContact));
});

router.post('/', (req, res) => {
  const name = cleanText(req.body?.name, 80);
  const method = cleanText(req.body?.method, 120);
  const relation = cleanText(req.body?.relation, 50) || 'Other';
  if (name.length < 2) return fail(res, 400, 'Enter the contact’s full name.', 'INVALID_CONTACT_NAME');
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(method);
  const isPhone = /^\+?[0-9][0-9\s().-]{6,24}$/.test(method);
  if (!isEmail && !isPhone) return fail(res, 400, 'Enter a valid email address or phone number.', 'INVALID_CONTACT_METHOD');

  const id = makeId();
  const invite = makeInvitation();
  try {
    const add = db.transaction(() => {
      db.prepare(`INSERT INTO trusted_contacts
        (id, owner_user_id, contact_name, contact_method, relationship_label, invite_token_hash, invite_expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(id, req.user.id, name, method, relation, invite.tokenHash, invite.expiresAt);
      logActivity(db, req.user.id, 'contact_added', 'Trusted contact added', `${name} · ${relation}`);
    });
    add();
  } catch (error) {
    if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE' || String(error?.message || '').includes('UNIQUE constraint failed')) {
      return fail(res, 409, 'This contact is already in your Trusted Circle.', 'CONTACT_EXISTS');
    }
    throw error;
  }

  const row = db.prepare('SELECT * FROM trusted_contacts WHERE id = ? AND owner_user_id = ?').get(id, req.user.id);
  return ok(res, {
    contact: mapContact(row),
    inviteToken: invite.token,
    inviteExpiresAt: invite.expiresAt,
  }, 201);
});

router.post('/:contactId/invite', (req, res) => {
  const contact = db.prepare('SELECT * FROM trusted_contacts WHERE id = ? AND owner_user_id = ?')
    .get(req.params.contactId, req.user.id);
  if (!contact) return fail(res, 404, 'Contact not found.', 'CONTACT_NOT_FOUND');
  if (contact.consent_status === 'accepted') return fail(res, 409, 'This invitation has already been accepted.', 'INVITATION_ALREADY_ACCEPTED');
  if (contact.consent_status === 'declined') return fail(res, 409, 'This contact declined the previous invitation. Remove and add them again if they want a new invitation.', 'INVITATION_DECLINED');

  const invite = makeInvitation();
  db.prepare(`UPDATE trusted_contacts
    SET invite_token_hash = ?, invite_expires_at = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND owner_user_id = ? AND consent_status = 'pending'`)
    .run(invite.tokenHash, invite.expiresAt, contact.id, req.user.id);

  return ok(res, { inviteToken: invite.token, inviteExpiresAt: invite.expiresAt });
});

router.delete('/:contactId', (req, res) => {
  const remove = db.transaction(() => {
    const result = db.prepare('DELETE FROM trusted_contacts WHERE id = ? AND owner_user_id = ?')
      .run(req.params.contactId, req.user.id);
    if (result.changes) logActivity(db, req.user.id, 'contact_removed', 'Trusted contact removed', 'A contact was removed from your circle.');
    return result.changes;
  });
  const removed = remove();
  if (!removed) return fail(res, 404, 'Contact not found.', 'CONTACT_NOT_FOUND');
  return ok(res, { deleted: true });
});

export default router;
