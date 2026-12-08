# SafeVoice AI — Phase 5: Safety Automation & Trusted Circle

SafeVoice AI is a responsive React application backed by an Express API and a persistent SQLite database.

## What Phase 5 includes

- Account registration and sign-in with bcrypt password hashing and an HttpOnly session cookie
- Private user profile and preference storage
- Incident reports stored in SQLite, including anonymous-to-reviewer mode and private evidence uploads
- Trusted Circle invitations with one-time, seven-day share links and an acceptance page
- Safe Journey creation, user-initiated check-ins, and overdue check-in detection
- Server-side missed-check-in monitor with private in-app reminders
- Private emergency-event records in Activity and in-app Notifications
- Activity timeline and in-app notifications
- Role-protected admin/reviewer report queue and status-review audit records
- Privacy-thresholded risk-map aggregates (an area is shown only after at least three verified reports)
- Optional Gemini-powered bilingual Guide endpoint; chat prompts are not stored by SafeVoice

The existing visual theme and page structure are retained. Vite proxies `/api` to the Express service during development.

## Requirements

- Node.js 20.11+ (Node.js 22 LTS recommended)
- npm 9+
- Windows PowerShell, macOS Terminal, or Linux shell

## Install and run

Open the `SafeVoice-AI` folder in VS Code, then run these commands from the project root:

```powershell
npm install
npm run setup
npm run db:check
npm run dev
```

The setup command creates a local `.env` file with a random JWT secret. Keep `.env` private and do not commit it.

- Frontend: http://localhost:5173
- Backend health: http://localhost:3001/health
- API health: http://localhost:3001/api/health
- SQLite database: `server/data/safevoice.sqlite`
- Private uploaded evidence: `server/storage/uploads/`

`npm run dev` starts the API and Vite together. Stop both with Ctrl+C in that terminal.

## First account and administrator

1. Open the frontend and choose **Create account**.
2. Register a normal user account. Public registration never creates an administrator.
3. If an admin/reviewer workspace is needed, stop the dev server and run:

```powershell
npm run create-admin
```

The command asks for a name and email, then prompts for a hidden password of at least 12 characters. It creates a separate administrator account. Start the app again with `npm run dev` and sign in with that account.

## Optional Gemini Guide

The Guide endpoint is disabled until a Gemini API key is configured. Add the key only to the server-side `.env` file:

```env
GEMINI_API_KEY=your_server_side_key
GEMINI_MODEL=gemini-2.5-flash
```

Never put the key in frontend code or a `VITE_` variable. The model name is configurable; use a model enabled for your Google AI Studio/API project. If no key is set, the Guide returns a clear configuration message instead of pretending to generate an AI answer.

## Useful commands

```powershell
npm run dev          # frontend + backend
npm run build        # TypeScript check + production frontend build
npm run typecheck    # TypeScript check only
npm run db:check     # SQLite integrity + table check
npm run test         # backend unit tests
npm run create-admin # create a protected administrator account
```

## Core API routes

| Area | Routes |
|---|---|
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` |
| Profile | `GET /api/profile`, `PATCH /api/profile` |
| Reports | `GET /api/reports/mine`, `POST /api/reports`, private attachment download route |
| Trusted Circle | `GET /api/contacts`, `POST /api/contacts`, `POST /api/contacts/:id/invite`, `DELETE /api/contacts/:id` |
| Invitation acceptance | Public `GET /api/invitations/:token` and `POST /api/invitations/:token/accept` |
| Safe Journey | `GET /api/journeys/current`, `GET /api/journeys`, `POST /api/journeys`, check-in and cancel routes |
| Safety events | `POST /api/emergency` records a private in-app event |
| Activity | `GET /api/activity` |
| Notifications | `GET /api/notifications`, mark-one-read and read-all routes |
| Risk map | `GET /api/map/clusters?period=7d\|30d\|all` |
| Guide | `POST /api/guide/chat` |
| Admin | `GET /api/admin/reports`, `PATCH /api/admin/reports/:id/status` |

All private routes require the signed-in session. Admin routes additionally require the `admin` or `reviewer` role.

## Privacy and safety boundaries

- Passwords are stored as bcrypt hashes, never as plain text.
- The browser session is an HttpOnly cookie; the frontend does not read the session token.
- Anonymous reports retain a private owner link so the reporter can see their own submission. The reviewer API hides the reporter's name for anonymous reports. This is anonymity from reviewers, not an assertion that the database operator cannot identify the account.
- Evidence files are stored outside the public web folder and served only after an ownership/role check. Upload limit: 8 MB per file, up to 3 files per report; JPG, PNG, WEBP and PDF are accepted.
- Risk-map APIs do not return individual reports, exact coordinates, or user-entered area labels. An aggregate cluster is returned only when at least three verified reports share an area label.
- Guide messages are sent to Gemini only when configured and are not saved in the SafeVoice database. Do not enter passwords, exact addresses, or unnecessary identifying details into the Guide.
- Trusted Circle invitations are shared manually by the account owner. The invitation token is stored as a SHA-256 hash, expires after seven days, and can be rotated for pending contacts. Anyone holding the private link can accept it; this does not independently verify the recipient's email address or phone number. A `localhost` invitation URL only works on the same computer; use a reachable network address or deployed domain for another device.
- Safe Journey stores the destination and check-in window. The server checks for overdue journeys and records a private in-app reminder after the configured grace period (`CHECKIN_GRACE_MINUTES`, default 5). The user must still check in manually.
- Missed check-in and emergency events are **in-app only**. No email, SMS, WhatsApp message, phone call, GPS tracking, or emergency dispatch is sent. The trusted contact must be contacted separately by the user.
- The browser polls for journey and notification updates while the app is open; the server-side monitor continues while the API process is running. Optional server settings are `CHECKIN_GRACE_MINUTES=5` and `SAFETY_MONITOR_INTERVAL_MS=15000`.
- The Emergency action records a private event in Activity. It does not alert anyone. In immediate danger, use the direct emergency-call action or contact local emergency services.
- Email verification, password reset, account deletion, external alert delivery, and production hosting configuration are future work.

SafeVoice is a safety-support tool, not an emergency service. Do not rely on it as a substitute for local emergency services.

## Deployment note

SQLite requires persistent storage. Deploy the API only on a host with a persistent disk/volume, and back up both `server/data/safevoice.sqlite` and `server/storage/uploads/`. Do not use an ephemeral serverless filesystem for the database. If frontend and API are hosted on different domains, configure `CLIENT_ORIGIN`, `COOKIE_SAME_SITE=none`, HTTPS, and credentialed CORS carefully; a same-origin reverse proxy is preferred.
