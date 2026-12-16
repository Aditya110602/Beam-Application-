# OrgFlow Role Guide, Admin Guide & Production Deployment Checklist

## 1. User Guide by Role
- **CEO**: Accesses **CEO Command** (KPIs, department drill-down, alerts, CSV export), **App Launcher** across every module, **Administration**, and **AI Assistant** (`company` scope). All sensitive CEO views are written to `audit_logs`.
- **CTO**: Runs **R&D Studio** (Projects, Sprints, Kanban/List/Gantt, Engineer Workload, CTO Evaluation panel) and **Tasks/Performance** within R&D. Blocked from Accounts & Payroll.
- **R&D Engineer / Operator**: Uses **Tasks & Time** (one active UTC timer, task flow, variance, personal performance breakdown, dispute submission). Operators also have **Operator Mobile View** with large touch controls and **English / Hindi / Marathi** labels.
- **Production Manager / Line In-charge**: Manages **Production** line board (`RUNNING/IDLE/ISSUE/MAINTENANCE`), shift targets vs actuals, downward task assignment, and team performance context.
- **QC Inspector**: Runs **Quality Control** inspection checklists across Production, logs defects, and tracks corrective actions.
- **HR Manager**: Manages **Human Resources** directory, org chart, attendance, leaves, and employee onboarding via SMTP activation links.
- **Accounts Manager / Accountant**: Manages **Accounts & Finance** invoices, expenses, and AES-256-GCM encrypted payroll runs.

## 2. Admin Guide
- **Dynamic Org Management**: Add departments, designations, and acyclic reporting lines in **Administration → Departments** without code changes.
- **Roles Matrix**: Adjust `Role × Permission × Scope` in **Administration → Roles Matrix** (self-promotion blocked; CEO/CTO roles restricted to CEO).
- **SMTP & Email Logs**: Configure host, port, TLS, and encrypted credentials in **Administration → SMTP & Email** and verify via **Send Test Email**.
- **Feature Flags & Health**: Toggle modules and inspect PostgreSQL/Redis health in **Administration → System Health**.

## 3. Privacy & DPDP Act Readiness
- Sensitive PII/financial columns (`salary_encrypted`, `bank_account_encrypted`, `totp_secret_encrypted`, `total_amount_encrypted`, `password_encrypted`) are encrypted with AES-256-GCM.
- Soft-delete (`deleted_at`, `deleted_by`) + append-only `audit_logs` preserve accountability while supporting export/deactivation on request.

## 4. Production Deployment Checklist
1. Generate unique 64-char hex secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `APP_ENCRYPTION_KEY`.
2. Set `NODE_ENV=production`, `COOKIE_SECURE=true`, and strict `CORS_ORIGINS=https://your-domain`.
3. Configure HTTPS reverse proxy (TLS 1.3) in front of Next.js (`:3000`) and NestJS (`:4000`).
4. Configure transactional SMTP (SES/SendGrid/Brevo/Postmark) with SPF, DKIM, and DMARC (`docs/SMTP_AND_DELIVERABILITY.md`).
5. Run `npx prisma migrate deploy` and schedule automated PostgreSQL backups + nightly `performance_snapshots` cron.
6. Set `ANTHROPIC_API_KEY` and `AI_MONTHLY_COST_CAP_USD` on the API server only.
