# SafeVoice AI — Public Landing & Separate Authentication

This patch adds a public landing page and separates the Admin and User sign-in experiences without replacing the existing dashboard, safety tools, SQLite data, Gemini configuration, or API routes.

## What changes

- `/` displays the public SafeVoice AI landing page when signed out; signed-in users still see their existing Home dashboard.
- `/user-login` is the user sign-in/sign-up page. `/login` remains as a compatibility redirect.
- `/admin-login` is a separate administrator sign-in page that accepts the administrator username (or the account email for existing reviewer accounts).
- `/admin-login` displays the shared classroom-demo username and password, each with its own Copy button. The form is prefilled so an evaluator can sign in directly.
- Demo admin access is provisioned from the server-side `ADMIN_BOOTSTRAP_PASSWORD` environment variable. The password is hashed in SQLite; the frontend only displays the intentionally public demo credential.
- Demo admin login does not force a first-login password change. The demo account is synchronized on server startup so the visible credential stays aligned with the backend environment.
- Do not store real reports, personal details, or sensitive data in this public demo. Anyone who knows the shared credentials can access the demo admin dashboard.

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

## Configure the public demo administrator account

For Render, open the service's **Environment** page and set `ADMIN_BOOTSTRAP_PASSWORD` to the same public demo password shown on `/admin-login`. The demo username is fixed to `Sadia Tabassum Raisa`, and the demo email is `sadia.tabassum.raisa@safevoice.demo`. Save the environment variable; Render will restart or redeploy the service. The server synchronizes the demo administrator on startup and disables the first-login password rotation.

For local development, set `ADMIN_BOOTSTRAP_PASSWORD` in your local `.env` before starting the server. The `SAFEVOICE_DEMO_MODE` setting defaults to `true`; set it to `false` only when switching to private administrator setup.

```powershell
& "$Extract\Setup_SafeVoice_Admin.ps1" -ProjectRoot $Project
```

- The shared demo username and password are displayed on the Admin Login page and can be copied separately.
- Set the matching `ADMIN_BOOTSTRAP_PASSWORD` on the server; do not commit it to GitHub.
- The demo account is intended only for classroom evaluation with sample data.

## Start

```powershell
Set-Location -LiteralPath $Project
npm run dev
```

Open `http://localhost:5173`.

## Security note

The Admin Login page intentionally displays copyable shared demo credentials for classroom evaluation. This is not a secure production authentication model. Anyone who can view the page can access the demo admin dashboard. Keep all real or private data out of the demo. For production, set `SAFEVOICE_DEMO_MODE=false` and provision private administrator credentials through server-only environment variables.
