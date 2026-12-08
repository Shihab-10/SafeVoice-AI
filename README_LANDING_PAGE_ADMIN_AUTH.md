# SafeVoice AI — Public Landing & Separate Authentication

This patch adds a public landing page and separates the Admin and User sign-in experiences without replacing the existing dashboard, safety tools, SQLite data, Gemini configuration, or API routes.

## What changes

- `/` displays the public SafeVoice AI landing page when signed out; signed-in users still see their existing Home dashboard.
- `/user-login` is the user sign-in/sign-up page. `/login` remains as a compatibility redirect.
- `/admin-login` is a separate administrator sign-in page that accepts the administrator username (or the account email for existing reviewer accounts).
- The admin username is `Sadia Tabassum Raisa` by default. The temporary password is entered privately during setup and is never printed or displayed on the public page.
- First-time admin login forces a password change to a new password of at least 12 characters before the admin dashboard is available.
- Admin usernames and the first-login password-rotation flag are added through additive SQLite migrations. Existing user records and safety data are preserved.

## Install

Run PowerShell from any folder:

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force

$Project = "$env:USERPROFILE\Downloads\SafeVoice_AI_Phase1\SafeVoice-AI"
$Zip = "$env:USERPROFILE\Downloads\SafeVoice_Landing_Page_Admin_Auth.zip"
$Extract = "$env:USERPROFILE\Downloads\SafeVoice_Landing_Page_Admin_Auth"

Expand-Archive -LiteralPath $Zip -DestinationPath $Extract -Force
& "$Extract\Install_SafeVoice_Landing.ps1" -ProjectRoot $Project
```

The installer creates a timestamped backup, checks the SafeVoice ports, applies only the listed patch files, runs the SQLite check, backend tests, and production build, and rolls back the changed source files if validation fails.

## Create or recover the administrator account

After the patch installs successfully:

```powershell
& "$Extract\Setup_SafeVoice_Admin.ps1" -ProjectRoot $Project
```

- Press Enter to keep the suggested username `Sadia Tabassum Raisa`.
- You may enter a real admin email, or press Enter to use the local-only fallback `sadia.tabassum.raisa@safevoice.local`.
- Enter your chosen temporary password privately when prompted. Keep it private; it must be replaced immediately after first sign-in.
- The setup command does not display or save the password in plain text.
- On the first Admin Portal sign-in, SafeVoice requires a new password of at least 12 characters.

## Start

```powershell
Set-Location -LiteralPath $Project
npm run dev
```

Open `http://localhost:5173`.

## Security note

The admin password is deliberately not shown on the public landing page or public Admin Login page. Publishing a working administrator password would let anyone who visits the site take over the safety platform. The username can be copied from the Admin Portal; the password remains private and is set through the local setup command.
