import { z } from 'zod';

export const TASK_STATUSES = [
  'CREATED',
  'ASSIGNED',
  'IN_PROGRESS',
  'REVIEW',
  'DONE',
  'REJECTED',
] as const;

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export const createTaskSchema = z.object({
  title: z.string().trim().min(2).max(240),
  description: z.string().trim().max(4000).optional(),
  projectId: z.string().uuid().optional().nullable(),
  sprintId: z.string().uuid().optional().nullable(),
  productionLineId: z.string().uuid().optional().nullable(),
  assigneeId: z.string().uuid().optional().nullable(),
  priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
  difficulty: z.coerce.number().int().min(1).max(5).default(3),
  estimatedMinutes: z.coerce.number().int().min(5).max(10080).default(60),
  deadline: z.string().datetime().optional().nullable(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  version: z.coerce.number().int().min(1),
  title: z.string().trim().min(2).max(240).optional(),
  description: z.string().trim().max(4000).optional().nullable(),
  assigneeId: z.string().uuid().optional().nullable(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  difficulty: z.coerce.number().int().min(1).max(5).optional(),
  estimatedMinutes: z.coerce.number().int().min(5).max(10080).optional(),
  deadline: z.string().datetime().optional().nullable(),
  status: z.enum(TASK_STATUSES).optional(),
});

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const addTaskCommentSchema = z.object({
  body: z.string().trim().min(1).max(2000),
});

export const startTimerSchema = z.object({
  taskId: z.string().uuid(),
});

export const manualTimeCorrectionSchema = z.object({
  taskId: z.string().uuid(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  manualReason: z.string().trim().min(5).max(1000),
});

export const createEvaluationSchema = z.object({
  taskId: z.string().uuid(),
  qualityScore: z.coerce.number().int().min(1).max(10),
  timelinessScore: z.coerce.number().int().min(1).max(10),
  innovationScore: z.coerce.number().int().min(1).max(10),
  comments: z.string().trim().max(2000).optional(),
});

export const scoreDisputeSchema = z.object({
  snapshotId: z.string().uuid(),
  reason: z.string().trim().min(5).max(2000),
});

export const scoreContextSchema = z.object({
  managerContext: z.string().trim().min(2).max(1000),
});

export const createProjectSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional(),
  targetDate: z.string().datetime().optional().nullable(),
});

export const createSprintSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  goal: z.string().trim().max(1000).optional(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
});

export const recordProductionOutputSchema = z.object({
  productionLineId: z.string().uuid(),
  shiftId: z.string().uuid(),
  unitsProduced: z.coerce.number().int().min(0),
  scrapUnits: z.coerce.number().int().min(0).default(0),
  notes: z.string().trim().max(1000).optional(),
});

export const updateLineStatusSchema = z.object({
  status: z.enum(['RUNNING', 'IDLE', 'ISSUE', 'MAINTENANCE']),
});

export const createInspectionSchema = z.object({
  productionLineId: z.string().uuid(),
  batchCode: z.string().trim().min(2).max(64),
  sampleSize: z.coerce.number().int().min(1),
  result: z.enum(['PASS', 'FAIL', 'REWORK_REQUIRED']),
  checklistJson: z.record(z.string(), z.unknown()).default({}),
  notes: z.string().trim().max(1000).optional(),
  defect: z
    .object({
      category: z.string().trim().min(2).max(80),
      severity: z.enum(['MINOR', 'MAJOR', 'CRITICAL']),
      quantity: z.coerce.number().int().min(1).default(1),
      description: z.string().trim().min(3).max(1000),
      correctiveAction: z.string().trim().max(1000).optional(),
    })
    .optional(),
});

export const createLeaveRequestSchema = z.object({
  leaveType: z.enum(['CASUAL', 'SICK', 'EARNED', 'UNPAID']),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  reason: z.string().trim().min(3).max(1000),
});

export const createInvoiceSchema = z.object({
  invoiceNumber: z.string().trim().min(2).max(48),
  customerName: z.string().trim().min(2).max(160),
  issueDate: z.string().datetime(),
  dueDate: z.string().datetime(),
  amount: z.coerce.number().positive(),
  currency: z.string().trim().min(3).max(8).default('INR'),
  notes: z.string().trim().max(1000).optional(),
});

export const createExpenseSchema = z.object({
  category: z.string().trim().min(2).max(64),
  description: z.string().trim().min(3).max(1000),
  amount: z.coerce.number().positive(),
  currency: z.string().trim().min(3).max(8).default('INR'),
  expenseDate: z.string().datetime(),
});

export const createPayrollRunSchema = z.object({
  periodLabel: z.string().trim().min(2).max(32),
  periodStart: z.string().datetime(),
  periodEnd: z.string().datetime(),
  totalAmount: z.coerce.number().positive(),
  employeeCount: z.coerce.number().int().min(1),
});

export const createVendorSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(160),
  contactEmail: z.string().trim().email().optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
});

export const createInventoryItemSchema = z.object({
  sku: z.string().trim().min(2).max(48),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(64),
  quantity: z.coerce.number().int().min(0),
  reorderLevel: z.coerce.number().int().min(0).default(10),
  unit: z.string().trim().max(16).default('pcs'),
  location: z.string().trim().max(80).optional(),
});

export const createPurchaseOrderSchema = z.object({
  poNumber: z.string().trim().min(2).max(48),
  vendorId: z.string().uuid(),
  totalAmount: z.coerce.number().positive(),
  expectedDate: z.string().datetime().optional().nullable(),
  notes: z.string().trim().max(1000).optional(),
});

export const aiQuerySchema = z.object({
  prompt: z.string().trim().min(2).max(2000),
  mode: z.enum(['query', 'summary', 'workload', 'draft']).default('query'),
});
