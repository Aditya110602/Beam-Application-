# OrgFlow Permission Matrix (`Role × Action × Scope`)

Every API endpoint is guarded by `PolicyGuard` and scoped by `ScopeHelper`. Effective access combines:
1. **Permission Key**: Granted via `role_permissions`.
2. **Scope**: `self` < `direct_reports` < `subtree` < `department` < `company`.
3. **Department Boundary**: Only `company` scope (CEO) crosses departments unless explicitly granted.

| Role | Code | 2FA Mandatory | Tasks & Time | Performance | R&D | Production & Quality | HR & Payroll | Accounts | Operations | Admin & Audit |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **CEO** | `CEO` | Yes | `company` (all) | `company` (all) | `company` (all) | `company` (all) | `company` (all, audited) | `company` (all, audited) | `company` (all) | `company` (all, incl. CEO/CTO roles) |
| **CTO** | `CTO` | Yes | `department` (R&D) assign/eval/approve | `subtree` + `department` | `department` manage | — | — | — (no payroll/accounts) | — | `user.create` (`department`), `audit.view` (`department`) |
| **R&D Head** | `RND_HEAD` | No | `department` (R&D) assign/eval | `department` | `department` manage | — | — | — | — | `user.view` (`department`) |
| **R&D Team Lead** | `RND_TEAM_LEAD` | No | `subtree` assign/eval/approve | `subtree` | `department` view | — | — | — | — | — |
| **R&D Engineer** | `RND_ENGINEER` | No | `self` view/log | `self` view/dispute | `department` view | — | `self` attendance/leave | — | — | — |
| **Production Manager** | `PRODUCTION_MANAGER` | No | `department` assign/eval/approve | `department` view/context | — | `department` manage | `department` attendance | — | — | `user.create` (`department`) |
| **Line In-charge** | `LINE_IN_CHARGE` | No | `subtree` assign/approve | `subtree` view/context | — | `subtree` manage | — | — | — | — |
| **Operator** | `OPERATOR` | No | `self` view/log | `self` view/dispute | — | `self` output | `self` attendance/leave | — | — | — |
| **QC Inspector** | `QC_INSPECTOR` | No | `self` view/log | `self` view/dispute | — | `department` (Production) inspect/defects | — | — | — | — |
| **Operations Manager** | `OPERATIONS_MANAGER` | No | `department` assign/approve | `department` view | — | — | — | — | `department` manage | `user.create` (`department`) |
| **HR Manager** | `HR_MANAGER` | Yes | `department` assign | `company` view (coaching) | — | — | `company` HR manage (payroll only with `payroll.view`) | — | — | `user.create` (`company` excl. CEO/CTO) |
| **Accounts Manager** | `ACCOUNTS_MANAGER` | Yes | `department` assign | `department` view | — | — | — | `company` manage + `payroll.process` | — | — |
| **Accountant** | `ACCOUNTANT` | Yes | `self` view/log | `self` view/dispute | — | — | — | `company` view/manage | — | — |
