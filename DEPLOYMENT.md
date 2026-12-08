# SafeVoice AI — single-service Render deployment

This repository is configured to serve the React/Vite frontend and Express API from one Render Web Service. The frontend uses same-origin `/api` requests; Vercel and a separate backend service are not required.

This is a classroom evaluation application, not a guaranteed emergency response service. External SMS/WhatsApp delivery is not implemented in this release; reminders are in-app and SOS shares are user-initiated.

## 1. Before deploying

- The Blueprint is defined in the root `render.yaml`.
- It creates one Node web service named `safevoice-ai`.
- The configured Starter web service and 1 GB persistent disk are paid Render resources. Review current pricing and add a payment method if Render requires one.
- A persistent disk is required for the SQLite database and uploaded evidence. Do not change this to an ephemeral filesystem for a live evaluation deployment.
- The build installs development dependencies, builds the Vite frontend, then prunes development dependencies before starting Express.

## 2. Create the Render service

1. Sign in to Render and open **Blueprints**.
2. Choose **New Blueprint Instance** (the wording may vary).
3. Connect the GitHub repository `Shihab-10/SafeVoice-AI`.
4. Select branch `main`; confirm the Blueprint file is `render.yaml` at the repository root.
5. Review the service and paid resource plan before applying. Do not create a second service manually; the Blueprint creates the single combined service.
6. If Render asks for `GEMINI_API_KEY`, enter a key only if the AI Guide feature is to be enabled. Otherwise leave it blank if the dashboard permits. `GEMINI_MODEL` is optional.
7. Apply the Blueprint and wait for the first deployment to finish.

The service uses a Render-generated `JWT_SECRET), `DB_PATH=/var/data/safevoice.sqlite`, and `UPLOAD_DIR=/var/data/uploads`. Keep the generated JWT secret stable across deployments. Do not put secrets in frontend variables or commit them to GitHub.

## 3. Verify the deployment

Open the service's assigned HTTPS URL:

- `https://YOUR-SERVICE.onrender.com/` — SafeVoice landing page
- `https://YOUR-SERVICE.onrender.com/health` — API health response

The React app and API share the same origin. The app sends requests to `/api`; no `SAFEVOICE_API_ORIGIN`, Vercel rewrite, or production `CLIENT_ORIGIN` setting is required. Refresh a nested frontend route to confirm React Router fallback works.

## 4. Create the administrator account

After the first successful deploy:

1. Open the service's **Shell** in Render.
2. Run `npm run bootstrap-admin`.
3. Enter the admin username and email when prompted.
4. Enter a temporary password in the hidden password prompt. It will not be echoed or printed.
5. Open the live site and select **Admin Access**.
6. Sign in with the username and temporary password. The first sign-in requires a new private password of at least 12 characters.

The bootstrap script creates or updates the designated admin account and marks it for a first-login password change. Never hardcode, publish, or display a real admin password in the public frontend. Do not use a shared classroom password for a production administrator.

## 5. Final smoke test

Use synthetic test data only:

- Open the landing page and verify Admin Access and User Access.
- Register a test user and verify sign-in, sign-out, and session persistence.
- Sign in as the separately provisioned admin and verify the dashboard.
- Submit a synthetic report and verify it appears in the admin dashboard.
- Test a small allowed evidence upload and retrieve it through the authorized account.
- Refresh nested routes and check the browser console for blocked assets or API errors.
- Restart/redeploy the service and confirm the database and uploaded evidence remain on the persistent disk.
- Check Render logs and the `/health` endpoint.

Do not test real emergency calls or rely on this classroom build for emergency response. Verify all features on the deployed domains before sharing the site.
