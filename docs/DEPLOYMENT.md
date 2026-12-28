# Deployment and initial setup

## Deployment safety

Do not run a cleanup query against an existing database to remove old samples. The previous demo seed may have been run in a database that now contains real user edits. This release removes the seed command and does not delete existing records. For a clean organization launch, create a new database with `render.org.yaml`.

## Render Blueprint setup

1. Push the repository to the Git provider connected to Render.
2. In Render, create a new Blueprint instance and choose `render.org.yaml` as the Blueprint file.
3. Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` to the initial CEO credentials. Set all requested SMTP values to a working company sender.
4. Review the paid service plans and confirm the expected charges in Render before creating resources.
5. Deploy. The API pre-deploy command runs `prisma migrate deploy`, then `org:bootstrap`. The API process starts only after that succeeds.
6. Sign in with the configured CEO email and password. Complete the emailed TOTP enrollment.
7. Open `/api/v1/health` on the API URL; it reports Postgres and Key Value health.

The first bootstrap creates permissions and system roles, one Leadership department, one CEO & Director designation, and one active CEO account. It does not create a fake employee, operational, accounting, or inventory dataset. Re-running bootstrap does not reset the existing CEO password.

## Deployment variables

Render generates `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `APP_ENCRYPTION_KEY`. Keep these stable after the app stores encrypted data. Changing `APP_ENCRYPTION_KEY` makes existing encrypted values unreadable.

Set `BOOTSTRAP_ADMIN_EMAIL` only for initial provisioning. Keep the same value for later Blueprint syncs. To change access later, use account recovery or the application admin tools.

Configure SMTP with a verified sender before the CEO's first login because CEO TOTP enrollment is required. SMTP examples are in [SMTP and email deliverability](SMTP_AND_DELIVERABILITY.md).

## Docker

Both Dockerfiles use `npm ci`, build the shared package and app, and start the web or API process. The API image does not seed sample data or provision a developer account at every container start. Use the production Blueprint's pre-deploy command for migrations and first-time bootstrap.
