# SafeVoice AI — Phase 7: Admin Dashboard & Security

Phase 7 extends the existing role-protected Admin workspace without replacing the existing SafeVoice pages or Phase 6 Emergency SOS workflow.

## Included

- Admin overview statistics for users, reports, journeys and active SOS events.
- Seven-day report trend and report-category breakdown.
- User search and filters, with safe account fields only (no password hashes or private profile fields).
- Admin-only account suspension/reactivation and role changes (`user`, `reviewer`, `admin`).
- Safeguards against self-suspension, self-role changes and removal/demotion of the last active administrator.
- Emergency event oversight that deliberately omits private message/note content and precise coordinates.
- Admin-only audit trail for role/status changes and incident review decisions.
- Rate limiting on `/api/admin` and role checks at the API layer.
- Verifies and mounts the existing Phase 6 `/api/emergency` route if the earlier installer left it unmounted.
- Responsive admin UI that follows the existing SafeVoice blush/rose visual language.

## Roles

- `admin`: overview, incident review, emergency oversight, user management and audit trail.
- `reviewer`: overview, incident review and emergency event overview. User management and audit trail remain admin-only.
- `user`: no access to `/admin` or `/api/admin`.

The existing `npm run create-admin` command creates an administrator interactively. Use a unique password of at least 12 characters. Do not share credentials in chat.

## Database

The additive schema creates `admin_audit_logs`. Existing tables and records are not dropped. The audit log records administrative action names, target references and small structured metadata; it does not store passwords, message content or precise GPS coordinates.

## Validation

The installer runs:

1. `npm run db:check`
2. `npm test` (scoped to `server/tests` by the Phase 6 test runner)
3. `npm run build`

If validation fails, it restores the files and SQLite snapshot included in the pre-install backup. The `.env` file, Gemini key, uploads and unrelated pages are not part of the payload.

## Install

Stop SafeVoice frontend/backend terminals with `Ctrl+C`, extract the ZIP, then run `Install_Phase7_Admin_Security.ps1` with `-ProjectRoot` pointing to the `SafeVoice-AI` folder.
