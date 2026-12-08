# SafeVoice AI — free single-service Render demo deployment

This repository is configured to serve the React/Vite frontend and Express API from one Render Free Web Service. The frontend uses same-origin `/api` requests. No Vercel project or paid Render Blueprint resources are required.

## Important free-plan limitations

Render Free web services are intended for testing and hobby projects, not production applications. They spin down after 15 minutes without inbound traffic and can take about a minute to wake up. Their filesystem is ephemeral: local SQLite databases and uploaded evidence files can be lost when the service sleeps, restarts, or redeploys. Free services cannot attach persistent disks and do not provide Render dashboard Shell access.

Therefore, this configuration is for a classroom/demo deployment with synthetic data only. Do not store real incident reports, personal information, evidence files, or depend on this service for emergency response. A durable deployment needs a persistent external database and file storage (and a suitable hosting plan).

Official limitations: https://render.com/docs/free

## 1. Create the free Blueprint

1. Open Render Dashboard → **Blueprints** → **New Blueprint Instance**.
2. Connect GitHub repository `Shihab-10/SafeVoice-AI`.
3. Choose branch `main`. Render reads the root `render.yaml`.
4. Review the resources. The service must show the **Free** plan. It should create one Web Service only; there is no paid disk or database in this demo configuration.
5. Apply the Blueprint and wait for the first build/deploy.

If Render shows a paid plan or asks to create a persistent disk, stop and do not confirm. Refresh the repository/Blueprint configuration and verify the latest `render.yaml` on the `main` branch.

## 2. Configure environment variables

The Blueprint generates `JWT_SECRET` and configures the temporary database and upload paths under `/tmp`.

When prompted, provide these server-only secrets in Render's environment-variable form:

- `ADMIN_BOOTSTRAP_EMAIL`: an email address reserved for the admin account
- `ADMIN_BOOTSTRAP_PASSWORD`: a temporary admin password, 8–128 characters
- `GEMINI_API_KEY`: optional; only needed for the AI Guide feature
- `GEMINI_MODEL`: optional model name supported by the configured Gemini API key

The admin name and username are set to **Sadia Tabassum Raisa** by the Blueprint. The admin password is hashed on the server and is never printed or included in frontend code. On the first Admin Portal sign-in, set a new private password of at least 12 characters.

If the Blueprint has already been created and did not ask for the two admin values, open the service → **Environment** → add the two variables above → save and redeploy.

## 3. Verify the app

Open the Render service's assigned HTTPS URL:

- `https://YOUR-SERVICE.onrender.com/` — SafeVoice landing page
- `https://YOUR-SERVICE.onrender.com/health` — service health response

Frontend and API share one origin. The app sends requests to `/api`; no `SAFEVOICE_API_ORIGIN`, Vercel rewrite, or production `CLIENT_ORIGIN` is required. Refresh a nested frontend route to verify the React Router fallback.

## 4. Demo checks only

Use synthetic test data:

- Open the landing page and test Admin Access and User Access.
- Register a disposable test user.
- Sign in as the admin and verify the dashboard.
- Submit a synthetic report and check the admin view.
- Test a small sample attachment.
- Refresh nested routes and inspect Render logs if anything fails.

Remember: test accounts, reports, and uploaded files can disappear after a free service sleeps, restarts, or redeploys. Repeated wake-ups may require a fresh admin sign-in using the bootstrap credentials. Never rely on this free demo for real safety incidents or long-term data storage.
