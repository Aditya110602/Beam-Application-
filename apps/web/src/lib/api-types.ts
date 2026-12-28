import type { AccessScope } from '@orgflow/shared';

export type NumericValue = number | string;

export interface DepartmentSummary {
  id: string;
  code: string;
  name: string;
}

export interface DesignationSummary {
  id: string;
  title: string;
  departmentId: string;
  level: number;
}

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  rolePermissions?: Array<{
    permission: { id: string };
    scope: AccessScope;
  }>;
}

export interface AdminUserSummary {
  id: string;
  fullName: string;
  email: string;
  status: string;
  department?: { name: string } | null;
  primaryRole?: { code: string } | null;
}

export interface PermissionSummary {
  id: string;
  key: string;
}

export interface SmtpSettingsSummary {
  provider: string;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  fromAddress: string;
  source: string;
  authMode: string;
}

export interface EmailLogSummary {
  id: string;
  recipient: string;
  template: string;
  status: string;
  attempts: number;
  createdAt: string;
}

export interface AuditLogSummary {
  id: string;
  createdAt: string;
  action: string;
  resourceType: string;
  actor?: { email: string } | null;
}

export interface SystemHealthSummary {
  services: { database: string; redis: string };
  metrics: { activeUsers: number; pendingUsers: number; activeSessions: number };
}

export interface FeatureFlagSummary {
  key: string;
  description: string;
  enabled: boolean;
}

export interface OdooStatusSummary {
  configured: boolean;
  baseUrl: string | null;
  databaseConfigured: boolean;
  apiKeyConfigured: boolean;
  version?: string;
  message?: string;
}

export interface AccountInvoiceSummary {
  id: string;
  invoiceNumber: string;
  customerName: string;
  amount: NumericValue;
  status: string;
}

export interface AccountExpenseSummary {
  id: string;
  category: string;
  description: string;
  amount: NumericValue;
  status: string;
}

export interface PayrollRunSummary {
  id: string;
  periodLabel: string;
  employeeCount: number;
  totalAmount: NumericValue | null;
  status: string;
}

export interface AccountsOverview {
  summary: { totalInvoiced: NumericValue; totalPaid: NumericValue; totalExpenses: NumericValue };
  invoices: AccountInvoiceSummary[];
  expenses: AccountExpenseSummary[];
  payrollRuns: PayrollRunSummary[];
  canViewPayroll: boolean;
}

export interface CeoDepartmentSummary {
  departmentId: string;
  code: string;
  name: string;
  headcount: number;
  totalTasks: number;
  completedTasks: number;
  avgPerformanceScore: number | null;
}

export interface CeoOverview {
  kpis: {
    activeEmployees: number;
    totalTasks: number;
    doneTasks: number;
    totalUnitsProduced: number;
    revenuePaidInr: NumericValue;
  };
  alerts: Array<{ severity: 'high' | 'medium'; title: string; detail: string }>;
  deptComparison: CeoDepartmentSummary[];
}

export interface CeoDepartmentEmployee {
  id: string;
  fullName: string;
  designation?: { title: string } | null;
  _count?: { assignedTasks: number };
  performanceSnapshots?: Array<{ hasEnoughData: boolean; totalScore: NumericValue }>;
}

export interface AttendanceSummary {
  id: string;
  workDate: string;
  status: string;
  user?: { fullName: string } | null;
}

export interface LeaveRequestSummary {
  id: string;
  leaveType: string;
  reason: string;
  status: string;
  user?: { fullName: string } | null;
}

export interface HrDirectoryUser {
  id: string;
  fullName: string;
  designation?: { title: string } | null;
  department?: { name: string } | null;
  profile?: { employeeCode: string } | null;
}

export interface HrReportingLine {
  id: string;
  subordinate: { fullName: string };
  manager: { fullName: string };
}

export interface HrOverview {
  attendance: AttendanceSummary[];
  leaveRequests: LeaveRequestSummary[];
  directory: HrDirectoryUser[];
  reportingLines: HrReportingLine[];
}

export interface InventoryItemSummary {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  reorderLevel: number;
  unit: string;
}

export interface PurchaseOrderSummary {
  id: string;
  poNumber: string;
  totalAmount: NumericValue;
  status: string;
  vendor?: { name: string } | null;
}

export interface OperationsOverview {
  inventoryItems: InventoryItemSummary[];
  purchaseOrders: PurchaseOrderSummary[];
}

export interface ProductionLineSummary {
  id: string;
  code: string;
  name: string;
  status: string;
  actualUnits: number;
  targetUnits: number;
  qcPassRatePct: number;
  scrapUnits: number;
  inCharge?: { fullName: string } | null;
}

export interface ShiftSummary {
  id: string;
  name: string;
}

export interface ProductionBoard {
  lines: ProductionLineSummary[];
  shifts: ShiftSummary[];
}

export interface QualityOverview {
  summary: { totalInspections: number; passRatePct: number; openDefects: number };
  lines: Array<{ id: string; name: string }>;
  inspections: Array<{
    id: string;
    batchCode: string;
    sampleSize: number;
    result: string;
    productionLine?: { name: string } | null;
  }>;
}

export interface RndTaskSummary {
  id: string;
  title: string;
  status: string;
  version: number;
  priority: string;
  estimatedMinutes: number;
  loggedMinutes: number;
  assignee?: { fullName: string } | null;
}

export interface RndWorkspace {
  projects: Array<{
    id: string;
    name: string;
    sprints: Array<{ name: string }>;
    tasks: RndTaskSummary[];
  }>;
  workload: Array<{
    userId: string;
    fullName: string;
    taskCount: number;
    estimatedMinutes: number;
    loggedMinutes: number;
  }>;
}

export interface TaskSummary {
  id: string;
  title: string;
  status: string;
  version: number;
  priority: string;
  difficulty: number;
  estimatedMinutes: number;
  loggedMinutes: number;
  varianceMinutes: number;
  assignee?: { fullName: string } | null;
}

export interface ActiveTimerSummary {
  startedAt: string;
  task: { id: string; title: string };
}

export interface TimeLogSummary {
  id: string;
  durationSeconds: number;
  approvalStatus: string;
  user: { fullName: string };
  task: { title: string };
}

export interface PerformanceSnapshotSummary {
  id: string;
  hasEnoughData: boolean;
  totalScore: NumericValue;
  completedTaskCount: number;
  onTimeScore: NumericValue;
  qualityScore: NumericValue;
  efficiencyScore: NumericValue;
  managerRatingScore: NumericValue;
  managerContext: string | null;
  user: { id: string };
}

export interface LeaderboardRowSummary {
  id: string;
  totalScore: NumericValue;
  user: { fullName: string };
}
