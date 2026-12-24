# BeamOptics SMTP and Email Deliverability

## Configure Gmail or Outlook

SMTP is configured in **Administration → SMTP & Email** or in the API environment. The Admin panel has presets for Gmail, Outlook.com, Microsoft 365 / Exchange Online, and custom SMTP.

| Provider | SMTP endpoint | Authentication |
| --- | --- | --- |
| Gmail | `smtp.gmail.com:465` (TLS) or `:587` (STARTTLS) | Google App Password or OAuth2 |
| Outlook.com | `smtp-mail.outlook.com:587` (STARTTLS) | Account-supported SMTP authentication |
| Microsoft 365 | `smtp.office365.com:587` (STARTTLS) | OAuth2 recommended; SMTP AUTH must be enabled for the mailbox |
| MailHog | `localhost:1025` | None; development only |

The account shown in the supplied screenshot is the sender address: `beamopticsdeveloper@gmail.com`. The Google account password is not used. For password mode, enable Google 2-Step Verification, create an App Password, and set `SMTP_PASS` to that app password. For OAuth2, set `SMTP_AUTH_MODE=oauth2` and provide the OAuth client ID, client secret, and refresh token in `apps/api/.env`.

For Microsoft 365 OAuth2, also set `SMTP_OAUTH_ACCESS_URL` to `https://login.microsoftonline.com/<tenant-id>/oauth2/v2.0/token`. The Entra app and refresh token need SMTP.Send consent. Keep OAuth credentials out of `NEXT_PUBLIC_*` variables and source control.

Example Gmail environment:

```dotenv
SMTP_PROVIDER=gmail
SMTP_AUTH_MODE=password
SMTP_USER=beamopticsdeveloper@gmail.com
SMTP_PASS=your-google-app-password
SMTP_FROM="BeamOptics Security <beamopticsdeveloper@gmail.com>"
```

Set `SMTP_AUTH_MODE=none` for a local SMTP relay that does not require credentials. Use the SMTP test button from Admin before relying on password-reset or TOTP setup emails.

## Authenticator setup

When an account first needs 2FA, the API emails its unique TOTP setup key and `otpauth://` link to that account's registered email. The user adds the account in Google Authenticator or another compatible TOTP app, then enters the rotating six-digit code during sign-in. The setup secret is encrypted in the database, and email content is not written into the email log.

The local development auth bypass skips sign-in and TOTP while enabled. Set `DEV_AUTH_BYPASS=false` in `apps/api/.env` and `NEXT_PUBLIC_DEV_AUTH_BYPASS=false` in `apps/web/.env.local` to exercise the real password and TOTP flow.

## Deliverability and production

1. Use a dedicated sending provider and sender identity. Gmail is suitable for development and low-volume internal use; a transactional provider or Workspace SMTP relay is more suitable for production volume.
2. Publish a single SPF record authorizing the chosen provider and keep total DNS lookups below the provider's limit.
3. Enable DKIM signing in the provider console and publish its selector records.
4. Start DMARC in monitoring mode, review alignment, then tighten policy once legitimate traffic passes.
5. Database SMTP passwords are encrypted with AES-256-GCM using `APP_ENCRYPTION_KEY`. Email jobs retry with exponential backoff and attempts are recorded in `email_log`.
