# OrgFlow SMTP & Email Deliverability Guide

## Supported Transactional Providers
OrgFlow uses standard Nodemailer over SMTP (`STARTTLS` on port 587 or implicit `TLS` on port 465), configurable in **Admin → SMTP & Email Logs**.

| Provider | Recommended Host | Port | TLS Mode | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **MailHog (Local Dev)** | `localhost` / `mailhog` | `1025` | `secure: false` | Web UI on `http://localhost:8025` |
| **Amazon SES** | `email-smtp.<region>.amazonaws.com` | `587` | `secure: false` (STARTTLS) | Create dedicated IAM SMTP credentials; exit SES sandbox before prod |
| **SendGrid** | `smtp.sendgrid.net` | `587` | `secure: false` (STARTTLS) | Username: `apikey`, Password: `<SendGrid API Key>` |
| **Brevo (Sendinblue)** | `smtp-relay.brevo.com` | `587` | `secure: false` (STARTTLS) | Authenticate domain & use SMTP relay key |
| **Postmark** | `smtp.postmarkapp.com` | `587` | `secure: false` (STARTTLS) | Enable separate transactional stream; fast bounce webhooks |

## SPF / DKIM / DMARC Production Checklist
Before sending activation or security emails from your domain (e.g. `orgflow.company.com`):

1. **Dedicated Sending Subdomain**: Send transactional mail from `mail.orgflow.company.com` (keeps corporate root domain reputation isolated).
2. **SPF Record (TXT)**:
   - Publish a single `v=spf1` record authorizing only your transactional provider's include (e.g. `v=spf1 include:amazonses.com -all`).
   - Keep total DNS lookups under 10.
3. **DKIM Signing (CNAME / TXT)**:
   - Enable 2048-bit DKIM keys in your provider console and publish all CNAME/TXT selector records (`selector1._domainkey.mail.orgflow.company.com`).
   - Verify signature alignment (`d=mail.orgflow.company.com` matches `From:` domain).
4. **DMARC Policy (TXT at `_dmarc.orgflow.company.com`)**:
   - Start monitoring: `v=DMARC1; p=none; rua=mailto:dmarc@company.com; fo=1;`
   - Once alignment is >99%, tighten to `p=quarantine` then `p=reject; adkim=s; aspf=s;`.
5. **Security & Queue Resilience**:
   - Credentials stored in `smtp_settings.password_encrypted` are encrypted with AES-256-GCM (`APP_ENCRYPTION_KEY`).
   - All emails enqueue to BullMQ (`email-queue`) with 5 retries and exponential backoff; every attempt is recorded in `email_log`.
   - SMTP or Redis outages never block user creation (`POST /api/v1/users`).
