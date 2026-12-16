import { PERMISSIONS } from './permissions';

export interface LauncherModuleDefinition {
  id: string;
  title: string;
  description: string;
  href: string;
  iconName: string;
  requiredPermissions: string[];
  requiredRoleCodes?: string[];
  featureFlagKey?: string;
  phaseLabel: string;
}

export const LAUNCHER_MODULES: LauncherModuleDefinition[] = [
  {
    id: 'ceo-dashboard',
    title: 'CEO Command',
    description: 'Company-wide KPIs, department comparisons & alerts',
    href: '/modules/ceo-dashboard',
    iconName: 'LayoutDashboard',
    requiredPermissions: [PERMISSIONS.REPORT_VIEW],
    requiredRoleCodes: ['CEO'],
    phaseLabel: 'Active',
  },
  {
    id: 'tasks',
    title: 'Tasks & Time',
    description: 'My tasks, live UTC timer & performance score',
    href: '/modules/tasks',
    iconName: 'CheckSquare',
    requiredPermissions: [PERMISSIONS.TASK_VIEW, PERMISSIONS.TIME_LOG],
    phaseLabel: 'Active',
  },
  {
    id: 'rnd',
    title: 'R&D Studio',
    description: 'Projects, sprints, Kanban/Gantt & CTO evaluations',
    href: '/modules/rnd',
    iconName: 'Cpu',
    requiredPermissions: [PERMISSIONS.RND_PROJECT_VIEW, PERMISSIONS.RND_PROJECT_MANAGE],
    phaseLabel: 'Active',
  },
  {
    id: 'production',
    title: 'Production',
    description: 'Lines, shift targets, output & operator mobile console',
    href: '/modules/production',
    iconName: 'Factory',
    requiredPermissions: [PERMISSIONS.PRODUCTION_VIEW, PERMISSIONS.PRODUCTION_MANAGE],
    featureFlagKey: 'production_module',
    phaseLabel: 'Active',
  },
  {
    id: 'quality',
    title: 'Quality Control',
    description: 'Inspections, defect logs & corrective actions',
    href: '/modules/quality',
    iconName: 'ShieldCheck',
    requiredPermissions: [PERMISSIONS.QUALITY_INSPECT, PERMISSIONS.QUALITY_MANAGE],
    featureFlagKey: 'quality_module',
    phaseLabel: 'Active',
  },
  {
    id: 'operations',
    title: 'Operations',
    description: 'Inventory, procurement, vendors & dispatch tracking',
    href: '/modules/operations',
    iconName: 'Truck',
    requiredPermissions: [PERMISSIONS.OPERATIONS_VIEW, PERMISSIONS.OPERATIONS_MANAGE],
    phaseLabel: 'Active',
  },
  {
    id: 'hr',
    title: 'Human Resources',
    description: 'Directory, org chart, attendance, leave & reviews',
    href: '/modules/hr',
    iconName: 'Users',
    requiredPermissions: [PERMISSIONS.HR_VIEW, PERMISSIONS.HR_MANAGE, PERMISSIONS.ATTENDANCE_VIEW],
    featureFlagKey: 'hr_module',
    phaseLabel: 'Active',
  },
  {
    id: 'accounts',
    title: 'Accounts & Finance',
    description: 'Invoices, expenses, budgets & payroll runs',
    href: '/modules/accounts',
    iconName: 'Landmark',
    requiredPermissions: [PERMISSIONS.ACCOUNTS_VIEW, PERMISSIONS.ACCOUNTS_MANAGE, PERMISSIONS.PAYROLL_VIEW],
    featureFlagKey: 'accounts_module',
    phaseLabel: 'Active',
  },
  {
    id: 'admin',
    title: 'Administration',
    description: 'Users, roles matrix, departments, SMTP, audit & health',
    href: '/admin',
    iconName: 'Settings2',
    requiredPermissions: [
      PERMISSIONS.USER_CREATE,
      PERMISSIONS.ROLE_MANAGE,
      PERMISSIONS.DEPT_MANAGE,
      PERMISSIONS.SMTP_MANAGE,
      PERMISSIONS.AUDIT_VIEW,
    ],
    phaseLabel: 'Active',
  },
];
