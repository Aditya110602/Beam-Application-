# BeamOptics OrgFlow

BeamOptics OrgFlow is an internal organization app with an organization chart, role based access, people administration, tasks, and operational modules.

## What is included

- The organization chart uses the names and reporting lines supplied by the BeamOptics team. Ritesh Rameshchandra Kothari is shown as CEO & Director.
- New databases receive only system permissions, roles, the Leadership department, and one configured initial CEO account.
- The setup no longer inserts sample employees, passwords, payroll, invoices, projects, tasks, inventory, or vendors.
- Existing database records are preserved. Use a new database for a clean production launch.

## Local development

Requirements: Node.js 22+, npm, Docker Desktop, and Git.

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to `apps/api/.env` and set a local `BOOTSTRAP_ADMIN_EMAIL` plus a unique `BOOTSTRAP_ADMIN_PASSWORD` with at least 12 characters.
3. Start only local Postgres, Redis, and MailHog with `docker compose up -d db redis mailhog`.
4. Build and initialize the database:

   ```powershell
   npm run build --workspace=@orgflow/shared
   npm run prisma:generate
   npm run prisma:migrate --workspace=@orgflow/api
   npm run org:bootstrap
   ```

5. In another terminal, run `npm run dev:api` and `npm run dev:web`.
6. Open `http://localhost:3000`. The API health endpoint is `http://localhost:4000/api/v1/health`.

The initial CEO account requires two factor authentication. For local password reset and 2FA emails, configure SMTP or use the included MailHog relay. Never use a local auth bypass in production.

## Production deployment on Render

`render.org.yaml` creates a separate production web service, API, Postgres database, and persistent Key Value service. It uses a new database, so it does not touch or delete data in the existing trial database. Render Blueprints accept a custom configuration file path during setup; select `render.org.yaml`.

Before the initial deploy, provide these required secret values when Render prompts:

- `BOOTSTRAP_ADMIN_EMAIL`: the real CEO login email.
- `BOOTSTRAP_ADMIN_PASSWORD`: a unique password with at least 12 characters.
- SMTP host, authentication mode, username/password, and verified sender address. CEO login requires a TOTP setup email.

Render generates the JWT and encryption keys. The API runs database migrations and creates the first CEO during its paid pre-deploy command. Bootstrap is idempotent: later deploys leave the existing password alone, and changing the bootstrap email after setup is rejected.

The production Blueprint uses paid Render compute. Render documents that free services are for previews, free Postgres expires after 30 days, and free Key Value has no persistent data; check the current plan details before creating the Blueprint: [Render free instance limits](https://render.com/docs/free), [Render compute plans](https://render.com/docs/compute-plans).

After Render assigns service URLs, update `NEXT_PUBLIC_API_URL`, `WEB_URL`, and `CORS_ORIGINS` in the Blueprint if you use custom domains, then sync and deploy. Keep all real SMTP credentials and initial passwords in Render's secret fields, not in Git.

## Deployment files

- `render.yaml` is the existing preview deployment and keeps its current resource names. It no longer runs demo data setup.
- `render.org.yaml` is the clean production deployment described above.
- `apps/api/Dockerfile` runs the API process only; production migrations and initial setup happen before deploy.
- `.env.example` contains local development settings and no real account credentials.
