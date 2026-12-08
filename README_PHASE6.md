# SafeVoice AI — Phase 6: Emergency SOS

## What this phase adds
- Authenticated SOS event creation and lifecycle (`active`, `resolved`, `cancelled`).
- Optional browser geolocation capture initiated only by the user. Exact coordinates remain in browser memory and are not sent to the API or stored in SQLite.
- Optional selection of up to five accepted Trusted Circle contacts.
- Manual WhatsApp or email handoff with a message the user can review and send. The app never claims that a message was delivered.
- Copyable SOS message, direct `tel:999` link, active SOS restoration after refresh, and resolve/cancel actions.
- Private in-app Activity and Notifications records.

## Delivery limits
- No SMS, WhatsApp, email, phone call, police dispatch, or emergency service is triggered automatically.
- WhatsApp/email buttons open the user's app or mail client; the user must review and send.
- Location is only included after the user taps “Add my current location”. Precise coordinates are not persisted; a Maps link is generated locally when the user chooses to share.
- Browser geolocation requires permission and a secure context (localhost or HTTPS).
- In Bangladesh, users can call 999 directly from a device using the call link.

## Install
1. Stop the SafeVoice dev servers with Ctrl+C.
2. Extract the ZIP.
3. Run `Install_Phase6_Emergency_SOS.ps1 -ProjectRoot <SafeVoice project folder>`.
4. After successful validation, run `npm run dev`.

The installer requires the Phase 5 files (`server/src/routes/invitations.js` and `server/src/services/safety-monitor.js`) to be present. It backs up changed files, SQLite database/WAL/SHM, and `dist`, then runs `npm run db:check`, `npm test`, and `npm run build`. On failure, it restores the previous files and database snapshot.
