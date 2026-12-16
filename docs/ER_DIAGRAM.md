# OrgFlow Entity-Relationship Diagram

All tables include `created_at` (UTC), `updated_at` (UTC), `created_by`, `deleted_at` (soft delete), and `deleted_by`. Sensitive columns (`salary_encrypted`, `bank_account_encrypted`, `totp_secret_encrypted`, `total_amount_encrypted`, `password_encrypted`) are encrypted at rest with AES-256-GCM.

```mermaid
erDiagram
    departments ||--o{ departments : "parent_department_id"
    departments ||--o{ designations : "has"
    departments ||--o{ users : "belongs_to"
    departments ||--o{ projects : "owns"
    departments ||--o{ production_lines : "runs"

    designations ||--o{ users : "holds"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "mapped_in"
    roles ||--o{ users : "primary_role"
    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "assigned_to"

    users ||--|| employee_profiles : "has"
    users ||--o{ reporting_lines : "subordinate_id"
    users ||--o{ reporting_lines : "manager_id"
    users ||--o{ assignment_history : "history"
    users ||--o{ sessions : "holds"
    users ||--o{ activation_tokens : "receives"
    users ||--o{ audit_logs : "performs"
    users ||--o{ ai_query_log : "asks"
    users ||--o{ notifications : "receives"

    projects ||--o{ sprints : "contains"
    projects ||--o{ tasks : "tracks"
    sprints ||--o{ tasks : "scopes"
    production_lines ||--o{ tasks : "assigns"
    users ||--o{ tasks : "assignee"
    users ||--o{ tasks : "assigner"
    tasks ||--o{ task_comments : "has"
    tasks ||--o{ time_logs : "logged_on"
    tasks ||--o{ evaluations : "evaluated_by"

    users ||--o{ performance_snapshots : "nightly_score"
    performance_snapshots ||--o{ score_disputes : "disputed_in"

    production_lines ||--o{ production_targets : "targets"
    shifts ||--o{ production_targets : "shift"
    production_lines ||--o{ production_output : "produces"
    shifts ||--o{ production_output : "shift"
    production_lines ||--o{ inspections : "inspected"
    inspections ||--o{ defects : "logs"

    users ||--o{ attendance : "marks"
    users ||--o{ leave_requests : "requests"
    users ||--o{ expenses : "submits"
    vendors ||--o{ purchase_orders : "supplies"
```
