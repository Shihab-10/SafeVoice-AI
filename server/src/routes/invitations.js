import { Router } from 'express';
import { db } from '../db.js';
import { ok, fail, logActivity, createNotification } from '../utils.js';
import { hashInvitationToken, isValidInvitationToken } from '../services/invitations.js';

const router = Router();

function findInvitation(token) {
  return db.prepare(`
    SELECT c.id, c.contact_name, c.relationship_label, c.consent_status,
           c.invite_expires_at, c.invitation_accepted_at, u.full_name AS inviter_name
    FROM trusted_contacts c
    JOIN users u ON u.id = c.owner_user_id
    WHERE c.invite_token_hash = ?
  `).get(hashInvitationToken(token));
}

router.get('/:token', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const token = req.params.token;
  if (!isValidInvitationToken(token)) return fail(res, 404, 'This invitation link is not valid.', 'INVITATION_NOT_FOUND');

  const invite = findInvitation(token);
  if (!invite) return fail(res, 404, 'This invitation link is not valid or has already expired.', 'INVITATION_NOT_FOUND');

  if (invite.consent_status === 'pending' &&
      (!invite.invite_expires_at || Date.parse(invite.invite_expires_at) <= Date.now())) {
    return fail(res, 410, 'This invitation has expired. Ask the person who invited you to send a new link.', 'INVITATION_EXPIRED');
  }

  return ok(res, {
    inviterName: invite.inviter_name,
    invitedName: invite.contact_name,
    relationship: invite.relationship_label || 'Trusted contact',
    status: invite.consent_status,
    expiresAt: invite.invite_expires_at,
    acceptedAt: invite.invitation_accepted_at,
  });
});

router.post('/:token/accept', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const token = req.params.token;
  if (!isValidInvitationToken(token)) return fail(res, 404, 'This invitation link is not valid.', 'INVITATION_NOT_FOUND');

  const invite = findInvitation(token);
  if (!invite) return fail(res, 404, 'This invitation link is not valid or has already expired.', 'INVITATION_NOT_FOUND');
  if (invite.consent_status === 'accepted') return ok(res, { accepted: true, alreadyAccepted: true });
  if (invite.consent_status !== 'pending') return fail(res, 409, 'This invitation is no longer available.', 'INVITATION_NOT_PENDING');
  if (!invite.invite_expires_at || Date.parse(invite.invite_expires_at) <= Date.now()) {
    return fail(res, 410, 'This invitation has expired. Ask the person who invited you to send a new link.', 'INVITATION_EXPIRED');
  }

  const contact = db.prepare('SELECT id, owner_user_id, contact_name FROM trusted_contacts WHERE invite_token_hash = ?')
    .get(hashInvitationToken(token));
  if (!contact) return fail(res, 404, 'This invitation link is not valid.', 'INVITATION_NOT_FOUND');

  const accept = db.transaction(() => {
    const result = db.prepare(`
      UPDATE trusted_contacts
      SET consent_status = 'accepted', invitation_accepted_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND consent_status = 'pending'
    `).run(contact.id);
    if (!result.changes) return false;

    logActivity(
      db,
      contact.owner_user_id,
      'contact_invitation_accepted',
      'Trusted Circle invitation accepted',
      `${contact.contact_name} accepted the invitation link. Their email or phone number has not been independently verified.`,
    );
    createNotification(
      db,
      contact.owner_user_id,
      'Trusted Circle invitation accepted',
      `${contact.contact_name} accepted your invitation link. Their contact details have not been independently verified.`,
      'trusted_contact',
    );
    return true;
  });

  const accepted = accept();
  if (!accepted) return fail(res, 409, 'This invitation has already been used or is no longer available.', 'INVITATION_ALREADY_USED');
  return ok(res, { accepted: true, alreadyAccepted: false });
});

export default router;
