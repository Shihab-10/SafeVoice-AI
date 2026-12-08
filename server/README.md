# SafeVoice API and SQLite

The Express API runs from the project root with `npm run dev:api` or `npm start`.

## Database

SQLite is initialized from `server/sqlite/schema.sql` on startup. The database defaults to `server/data/safevoice.sqlite`; override with `DB_PATH` in `.env`. WAL mode, foreign keys, a busy timeout, and additive migrations are enabled.

## Storage

Private incident evidence is stored in `server/storage/uploads/`. Files are never exposed as a public static directory. Downloads pass through an authenticated ownership/role check.

## Security

- HttpOnly session cookie (`safevoice_session`)
- bcrypt password hashes
- JWT expiration
- Helmet security headers
- CORS origin allowlist and state-changing request Origin check
- Login/register and Guide rate limits
- Express JSON body limit
- Role checks for admin/reviewer APIs
- Parameterized SQL queries
- Hashed, expiring Trusted Circle invitation tokens
- Server-side missed-check-in monitor with in-app-only event records

## Important

Trusted Circle invitations are private links created by the account owner and shared manually. A link holder can accept the invitation, but acceptance does not independently verify an email address or phone number.

Missed check-ins and emergency actions create private in-app notifications/activity only. No external email, SMS, WhatsApp, phone call, GPS tracking, or emergency dispatch is sent. The user must check in manually and contact trusted people or emergency services separately.
