export const SCOPES = [
  'self',
  'direct_reports',
  'subtree',
  'department',
  'company',
] as const;

export type AccessScope = (typeof SCOPES)[number];

export const SCOPE_RANK: Record<AccessScope, number> = {
  self: 1,
  direct_reports: 2,
  subtree: 3,
  department: 4,
  company: 5,
};

export const PERMISSIONS = {
  // User & Org Admin
  USER_VIEW: 'user.view',
  USER_CREATE: 'user.create',
  USER_UPDATE: 'user.update',
  USER_DEACTIVATE: 'user.deactivate',
  ROLE_MANAGE: 'role.manage',
  DEPT_MANAGE: 'department.manage',
  REPORTING_MANAGE: 'reporting_line.manage',
  SMTP_MANAGE: 'smtp.manage',
  AUDIT_VIEW: 'audit.view',
  SYSTEM_HEALTH_VIEW: 'system.health.view',

  // Tasks & Time & Performance
  TASK_VIEW: 'task.view',
  TASK_CREATE: 'task.create',
  TASK_ASSIGN: 'task.assign',
  TASK_EVALUATE: 'task.evaluate',
  TIME_LOG: 'time.log',
  TIME_APPROVE: 'time.approve',
  PERFORMANCE_VIEW: 'performance.view',
  PERFORMANCE_DISPUTE: 'performance.dispute',
  PERFORMANCE_CONTEXT: 'performance.context',

  // Production & Quality
  PRODUCTION_VIEW: 'production.view',
  PRODUCTION_MANAGE: 'production.manage',
  QUALITY_INSPECT: 'quality.inspect',
  QUALITY_MANAGE: 'quality.manage',

  // R&D
  RND_PROJECT_VIEW: 'rnd.project.view',
  RND_PROJECT_MANAGE: 'rnd.project.manage',

  // HR
  HR_VIEW: 'hr.view',
  HR_MANAGE: 'hr.manage',
  ATTENDANCE_VIEW: 'attendance.view',
  LEAVE_MANAGE: 'leave.manage',

  // Accounts & Finance
  ACCOUNTS_VIEW: 'accounts.view',
  ACCOUNTS_MANAGE: 'accounts.manage',
  PAYROLL_VIEW: 'payroll.view',
  PAYROLL_PROCESS: 'payroll.process',

  // Operations
  OPERATIONS_VIEW: 'operations.view',
  OPERATIONS_MANAGE: 'operations.manage',

  // Reports & AI
  REPORT_VIEW: 'report.view',
  REPORT_EXPORT: 'report.export',
  AI_QUERY: 'ai.query',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const SYSTEM_ROLE_CODES = {
  CEO: 'CEO',
  CTO: 'CTO',
  DEVELOPER: 'DEVELOPER',
  RND_HEAD: 'RND_HEAD',
  RND_TEAM_LEAD: 'RND_TEAM_LEAD',
  RND_ENGINEER: 'RND_ENGINEER',
  PRODUCTION_MANAGER: 'PRODUCTION_MANAGER',
  LINE_IN_CHARGE: 'LINE_IN_CHARGE',
  OPERATOR: 'OPERATOR',
  QC_INSPECTOR: 'QC_INSPECTOR',
  OPERATIONS_MANAGER: 'OPERATIONS_MANAGER',
  HR_MANAGER: 'HR_MANAGER',
  ACCOUNTS_MANAGER: 'ACCOUNTS_MANAGER',
  ACCOUNTANT: 'ACCOUNTANT',
} as const;

export const MANDATORY_2FA_ROLE_CODES: ReadonlySet<string> = new Set([
  SYSTEM_ROLE_CODES.CEO,
  SYSTEM_ROLE_CODES.CTO,
  SYSTEM_ROLE_CODES.DEVELOPER,
  SYSTEM_ROLE_CODES.HR_MANAGER,
  SYSTEM_ROLE_CODES.ACCOUNTS_MANAGER,
  SYSTEM_ROLE_CODES.ACCOUNTANT,
]);

export const MODULES = [
  'launcher',
  'ceo-dashboard',
  'rnd',
  'production',
  'operations',
  'hr',
  'accounts',
  'quality',
  'tasks',
  'admin',
] as const;

export type AppModule = (typeof MODULES)[number];
