import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvoiceStatus, ProductionLineStatus } from '@prisma/client';
import { PERMISSIONS, SCOPE_RANK } from '@orgflow/shared';
import { z } from 'zod';
import { encryptSensitiveField } from '../config/crypto.util';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

const schemas = {
  project: z.object({ code: z.string().trim().min(2).max(32).transform((v) => v.toUpperCase()), name: z.string().trim().min(2).max(160), description: z.string().trim().max(2000).optional().nullable() }),
  sprint: z.object({ projectId: z.string().uuid(), name: z.string().trim().min(2).max(120), goal: z.string().trim().max(1000).optional().nullable(), startDate: z.string().date(), endDate: z.string().date() }),
  output: z.object({ productionLineId: z.string().uuid(), shiftId: z.string().uuid(), unitsProduced: z.number().int().min(0).max(1_000_000), scrapUnits: z.number().int().min(0).max(1_000_000).default(0), notes: z.string().trim().max(1000).optional().nullable() }),
  target: z.object({ productionLineId: z.string().uuid(), shiftId: z.string().uuid(), targetDate: z.string().date(), targetUnits: z.number().int().min(1).max(1_000_000) }),
  inspection: z.object({ productionLineId: z.string().uuid(), batchCode: z.string().trim().min(1).max(64), sampleSize: z.number().int().min(1).max(100_000), result: z.enum(['PASS', 'FAIL', 'REWORK_REQUIRED']), notes: z.string().trim().max(1000).optional().nullable() }),
  defect: z.object({ inspectionId: z.string().uuid(), category: z.string().trim().min(2).max(80), severity: z.enum(['MINOR', 'MAJOR', 'CRITICAL']), quantity: z.number().int().min(1).max(100_000).default(1), description: z.string().trim().min(3).max(2000) }),
  inventory: z.object({ sku: z.string().trim().min(2).max(48).transform((v) => v.toUpperCase()), name: z.string().trim().min(2).max(160), category: z.string().trim().min(2).max(64), quantity: z.number().int().min(0).max(1_000_000), reorderLevel: z.number().int().min(0).max(1_000_000).default(10), unit: z.string().trim().min(1).max(16).default('pcs') }),
  purchaseOrder: z.object({ poNumber: z.string().trim().min(2).max(48).transform((v) => v.toUpperCase()), vendorId: z.string().uuid(), totalAmount: z.number().positive().max(1_000_000_000), expectedDate: z.string().date().optional().nullable(), notes: z.string().trim().max(1000).optional().nullable() }),
  invoice: z.object({ invoiceNumber: z.string().trim().min(2).max(48).transform((v) => v.toUpperCase()), customerName: z.string().trim().min(2).max(160), issueDate: z.string().date(), dueDate: z.string().date(), amount: z.number().positive().max(1_000_000_000), currency: z.string().trim().min(3).max(8).default('INR'), notes: z.string().trim().max(1000).optional().nullable() }),
  expense: z.object({ category: z.string().trim().min(2).max(64), description: z.string().trim().min(3).max(1000), amount: z.number().positive().max(100_000_000), expenseDate: z.string().date() }),
  payroll: z.object({ periodLabel: z.string().trim().min(3).max(32), periodStart: z.string().date(), periodEnd: z.string().date(), totalAmount: z.number().positive().max(1_000_000_000), employeeCount: z.number().int().min(1).max(100_000) }),
  status: z.object({ status: z.enum(['RUNNING', 'IDLE', 'ISSUE', 'MAINTENANCE']) }),
  invoiceStatus: z.object({ status: z.enum(['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED']) }),
  defectResolve: z.object({ correctiveAction: z.string().trim().min(3).max(2000) }),
} as const;

type ModuleSlug = 'ceo-dashboard' | 'rnd' | 'production' | 'quality' | 'operations' | 'accounts';

function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException(result.error.flatten());
  return result.data;
}

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private module(slug: string): ModuleSlug {
    if (['ceo-dashboard', 'rnd', 'production', 'quality', 'operations', 'accounts'].includes(slug)) return slug as ModuleSlug;
    throw new NotFoundException('Workspace module not found');
  }

  private permission(actor: AuthActor, slug: ModuleSlug) {
    const viewOrManage = (view: string, manage: string) => actor.grants[view] ? view : manage;
    return {
      'ceo-dashboard': PERMISSIONS.REPORT_VIEW,
      rnd: viewOrManage(PERMISSIONS.RND_PROJECT_VIEW, PERMISSIONS.RND_PROJECT_MANAGE),
      production: viewOrManage(PERMISSIONS.PRODUCTION_VIEW, PERMISSIONS.PRODUCTION_MANAGE),
      quality: viewOrManage(PERMISSIONS.QUALITY_INSPECT, PERMISSIONS.QUALITY_MANAGE),
      operations: viewOrManage(PERMISSIONS.OPERATIONS_VIEW, PERMISSIONS.OPERATIONS_MANAGE),
      accounts: viewOrManage(PERMISSIONS.ACCOUNTS_VIEW, PERMISSIONS.ACCOUNTS_MANAGE),
    }[slug];
  }

  private require(actor: AuthActor, permission: string, minimum: 'self' | 'department' | 'company' = 'self') {
    const scope = this.policy.assertPermission(actor, permission, minimum);
    return scope;
  }

  private async lineWhere(actor: AuthActor, permission: string) {
    const scope = this.require(actor, permission);
    if (SCOPE_RANK[scope] >= SCOPE_RANK.company) return { deletedAt: null };
    if (SCOPE_RANK[scope] >= SCOPE_RANK.department) return { deletedAt: null, departmentId: actor.departmentId };
    const subordinateIds = SCOPE_RANK[scope] > SCOPE_RANK.self
      ? await this.policy.getSubordinateIds(actor.id, scope === 'subtree')
      : [];
    return { deletedAt: null, inChargeId: { in: [actor.id, ...subordinateIds] } };
  }

  private async projectWhere(actor: AuthActor) {
    const permission = actor.grants[PERMISSIONS.RND_PROJECT_VIEW]
      ? PERMISSIONS.RND_PROJECT_VIEW
      : PERMISSIONS.RND_PROJECT_MANAGE;
    const scope = this.require(actor, permission);
    if (SCOPE_RANK[scope] >= SCOPE_RANK.company) return { deletedAt: null };
    if (SCOPE_RANK[scope] >= SCOPE_RANK.department) return { deletedAt: null, departmentId: actor.departmentId };
    return { deletedAt: null, createdBy: actor.id };
  }

  private async financeWhere(actor: AuthActor, permission: string = PERMISSIONS.ACCOUNTS_VIEW) {
    const scope = this.require(actor, permission);
    return SCOPE_RANK[scope] >= SCOPE_RANK.company
      ? { deletedAt: null }
      : { deletedAt: null, createdBy: actor.id };
  }

  async get(actor: AuthActor, rawSlug: string) {
    const slug = this.module(rawSlug);
    this.require(actor, this.permission(actor, slug), slug === 'ceo-dashboard' ? 'company' : 'self');
    if (slug === 'ceo-dashboard') return this.executive(actor);
    if (slug === 'rnd') return this.rnd(actor);
    if (slug === 'production') return this.production(actor);
    if (slug === 'quality') return this.quality(actor);
    if (slug === 'operations') return this.operations(actor);
    return this.accounts(actor);
  }

  private async executive(actor: AuthActor) {
    const [departments, tasks, projects, lines, employees, invoices, openDefects] = await Promise.all([
      this.prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: 'asc' }, select: { id: true, code: true, name: true, _count: { select: { users: true, projects: true, productionLines: true } } } }),
      this.prisma.task.groupBy({ by: ['status'], where: { deletedAt: null }, _count: { _all: true } }),
      this.prisma.project.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.productionLine.groupBy({ by: ['status'], where: { deletedAt: null }, _count: { _all: true } }),
      this.prisma.user.count({ where: { deletedAt: null, status: 'ACTIVE' } }),
      this.prisma.invoice.aggregate({ where: { deletedAt: null, status: { in: [InvoiceStatus.SENT, InvoiceStatus.OVERDUE] } }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.defect.count({ where: { deletedAt: null, resolvedAt: null } }),
    ]);
    await this.audit.log({ actorId: actor.id, action: 'CEO_EXECUTIVE_DASHBOARD_VIEW', resourceType: 'report', departmentId: actor.departmentId });
    return {
      departments,
      metrics: { activeEmployees: employees, activeProjects: projects, openDefects, outstandingInvoices: invoices._count._all, outstandingAmount: invoices._sum.amount?.toString() ?? '0' },
      tasksByStatus: tasks.map((row) => ({ status: row.status, count: row._count._all })),
      productionByStatus: lines.map((row) => ({ status: row.status, count: row._count._all })),
    };
  }

  private async rnd(actor: AuthActor) {
    const where = await this.projectWhere(actor);
    const projects = await this.prisma.project.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 100, select: { id: true, code: true, name: true, description: true, status: true, startDate: true, targetDate: true, department: { select: { name: true } }, sprints: { where: { deletedAt: null }, orderBy: { startDate: 'desc' }, take: 4, select: { id: true, name: true, goal: true, status: true, startDate: true, endDate: true, _count: { select: { tasks: true } } } }, _count: { select: { tasks: true } } } });
    return { projects };
  }

  private async production(actor: AuthActor) {
    const linePermission = actor.grants[PERMISSIONS.PRODUCTION_VIEW]
      ? PERMISSIONS.PRODUCTION_VIEW
      : PERMISSIONS.PRODUCTION_MANAGE;
    const where = await this.lineWhere(actor, linePermission);
    const [lines, shifts, targets, outputs] = await Promise.all([
      this.prisma.productionLine.findMany({ where, orderBy: { name: 'asc' }, select: { id: true, code: true, name: true, status: true, department: { select: { name: true } }, inCharge: { select: { fullName: true } }, _count: { select: { outputs: true, inspections: true } } } }),
      this.prisma.shift.findMany({ where: { deletedAt: null }, orderBy: { startTime: 'asc' }, select: { id: true, code: true, name: true, startTime: true, endTime: true } }),
      this.prisma.productionTarget.findMany({ where: { deletedAt: null, productionLine: { is: where } }, orderBy: { targetDate: 'desc' }, take: 100, select: { id: true, targetDate: true, targetUnits: true, productionLine: { select: { name: true, code: true } }, shift: { select: { name: true } } } }),
      this.prisma.productionOutput.findMany({ where: { deletedAt: null, productionLine: { is: where } }, orderBy: { recordedAt: 'desc' }, take: 50, select: { id: true, recordedAt: true, unitsProduced: true, scrapUnits: true, productionLine: { select: { name: true } }, shift: { select: { name: true } }, operator: { select: { fullName: true } } } }),
    ]);
    return { lines, shifts, targets, outputs };
  }

  private async quality(actor: AuthActor) {
    const linePermission = actor.grants[PERMISSIONS.QUALITY_INSPECT]
      ? PERMISSIONS.QUALITY_INSPECT
      : PERMISSIONS.QUALITY_MANAGE;
    const lines = await this.lineWhere(actor, linePermission);
    const [inspections, defects] = await Promise.all([
      this.prisma.inspection.findMany({ where: { deletedAt: null, productionLine: { is: lines } }, orderBy: { inspectedAt: 'desc' }, take: 100, select: { id: true, batchCode: true, inspectedAt: true, sampleSize: true, result: true, notes: true, productionLine: { select: { id: true, name: true, code: true } }, inspector: { select: { fullName: true } }, _count: { select: { defects: true } } } }),
      this.prisma.defect.findMany({ where: { deletedAt: null, inspection: { is: { deletedAt: null, productionLine: { is: lines } } } }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, category: true, severity: true, quantity: true, description: true, correctiveAction: true, resolvedAt: true, inspection: { select: { batchCode: true, productionLine: { select: { name: true } } } } } }),
    ]);
    const permittedLines = await this.prisma.productionLine.findMany({ where: lines, select: { id: true, name: true, code: true } });
    return { inspections, defects, lines: permittedLines };
  }

  private async operations(actor: AuthActor) {
    const permission = actor.grants[PERMISSIONS.OPERATIONS_VIEW]
      ? PERMISSIONS.OPERATIONS_VIEW
      : PERMISSIONS.OPERATIONS_MANAGE;
    const scope = this.require(actor, permission);
    const scoped = SCOPE_RANK[scope] >= SCOPE_RANK.company;
    const [items, vendors, purchaseOrders] = await Promise.all([
      this.prisma.inventoryItem.findMany({ where: { deletedAt: null, ...(scoped ? {} : { createdBy: actor.id }) }, orderBy: { name: 'asc' }, take: 200, select: { id: true, sku: true, name: true, category: true, quantity: true, reorderLevel: true, unit: true, location: true } }),
      this.prisma.vendor.findMany({ where: { deletedAt: null, ...(scoped ? {} : { createdBy: actor.id }) }, orderBy: { name: 'asc' }, take: 100, select: { id: true, code: true, name: true, contactEmail: true, phone: true, rating: true } }),
      this.prisma.purchaseOrder.findMany({ where: { deletedAt: null, ...(scoped ? {} : { createdBy: actor.id }) }, orderBy: { orderDate: 'desc' }, take: 100, select: { id: true, poNumber: true, orderDate: true, expectedDate: true, totalAmount: true, status: true, vendor: { select: { name: true } } } }),
    ]);
    return { items, vendors, purchaseOrders };
  }

  private async accounts(actor: AuthActor) {
    const accountPermission = actor.grants[PERMISSIONS.ACCOUNTS_VIEW]
      ? PERMISSIONS.ACCOUNTS_VIEW
      : PERMISSIONS.ACCOUNTS_MANAGE;
    const where = await this.financeWhere(actor, accountPermission);
    const expenseUserWhere = await this.policy.buildUserScopeWhere(actor, accountPermission);
    const [invoices, expenses, payrollRuns] = await Promise.all([
      this.prisma.invoice.findMany({ where, orderBy: { issueDate: 'desc' }, take: 100, select: { id: true, invoiceNumber: true, customerName: true, issueDate: true, dueDate: true, amount: true, currency: true, status: true, notes: true } }),
      this.prisma.expense.findMany({ where: { deletedAt: null, submitter: { is: expenseUserWhere } }, orderBy: { expenseDate: 'desc' }, take: 100, select: { id: true, category: true, description: true, amount: true, currency: true, expenseDate: true, status: true, submitter: { select: { fullName: true } } } }),
      actor.grants[PERMISSIONS.PAYROLL_VIEW]
        ? this.prisma.payrollRun.findMany({ where: await this.financeWhere(actor, PERMISSIONS.PAYROLL_VIEW), orderBy: { periodStart: 'desc' }, take: 50, select: { id: true, periodLabel: true, periodStart: true, periodEnd: true, employeeCount: true, status: true, processedAt: true } })
        : Promise.resolve([]),
    ]);
    return { invoices, expenses, payrollRuns };
  }

  async create(actor: AuthActor, rawSlug: string, body: unknown) {
    const slug = this.module(rawSlug);
    const input = body as { action?: unknown };
    if (slug === 'rnd' && input.action === 'project') {
      this.require(actor, PERMISSIONS.RND_PROJECT_MANAGE);
      const data = parse(schemas.project, body);
      const project = await this.prisma.project.create({ data: { ...data, departmentId: actor.departmentId, status: 'ACTIVE', createdBy: actor.id }, select: { id: true, code: true, name: true, status: true } });
      await this.audit.log({ actorId: actor.id, action: 'RND_PROJECT_CREATED', resourceType: 'project', resourceId: project.id, departmentId: actor.departmentId });
      return project;
    }
    if (slug === 'rnd' && input.action === 'sprint') {
      this.require(actor, PERMISSIONS.RND_PROJECT_MANAGE);
      const data = parse(schemas.sprint, body);
      const projectWhere = await this.projectWhere(actor);
      const project = await this.prisma.project.findFirst({ where: { id: data.projectId, ...projectWhere }, select: { id: true } });
      if (!project) throw new ForbiddenException('Project is outside your scope');
      const startDate = new Date(`${data.startDate}T00:00:00.000Z`);
      const endDate = new Date(`${data.endDate}T00:00:00.000Z`);
      if (endDate < startDate) throw new BadRequestException('Sprint end date must be on or after start date');
      const sprint = await this.prisma.sprint.create({ data: { projectId: project.id, name: data.name, goal: data.goal, startDate, endDate, createdBy: actor.id }, select: { id: true, name: true, startDate: true, endDate: true, status: true } });
      await this.audit.log({ actorId: actor.id, action: 'RND_SPRINT_CREATED', resourceType: 'sprint', resourceId: sprint.id, departmentId: actor.departmentId });
      return sprint;
    }
    if (slug === 'production' && input.action === 'output') {
      this.require(actor, PERMISSIONS.PRODUCTION_MANAGE);
      const data = parse(schemas.output, body);
      const allowedLines = await this.lineWhere(actor, PERMISSIONS.PRODUCTION_MANAGE);
      const line = await this.prisma.productionLine.findFirst({ where: { id: data.productionLineId, ...allowedLines }, select: { id: true } });
      if (!line) throw new ForbiddenException('Production line is outside your scope');
      if (data.scrapUnits > data.unitsProduced) throw new BadRequestException('Scrap cannot exceed units produced');
      const shift = await this.prisma.shift.findFirst({ where: { id: data.shiftId, deletedAt: null }, select: { id: true } });
      if (!shift) throw new BadRequestException('Unknown shift');
      const row = await this.prisma.productionOutput.create({ data: { ...data, operatorId: actor.id, createdBy: actor.id }, select: { id: true, unitsProduced: true, scrapUnits: true, recordedAt: true } });
      await this.audit.log({ actorId: actor.id, action: 'PRODUCTION_OUTPUT_RECORDED', resourceType: 'production_output', resourceId: row.id, departmentId: actor.departmentId });
      return row;
    }
    if (slug === 'production' && input.action === 'target') {
      this.require(actor, PERMISSIONS.PRODUCTION_MANAGE);
      const data = parse(schemas.target, body);
      const allowedLines = await this.lineWhere(actor, PERMISSIONS.PRODUCTION_MANAGE);
      const line = await this.prisma.productionLine.findFirst({ where: { id: data.productionLineId, ...allowedLines }, select: { id: true } });
      if (!line) throw new ForbiddenException('Production line is outside your scope');
      const shift = await this.prisma.shift.findFirst({ where: { id: data.shiftId, deletedAt: null }, select: { id: true } });
      if (!shift) throw new BadRequestException('Unknown shift');
      const target = await this.prisma.productionTarget.create({ data: { productionLineId: line.id, shiftId: shift.id, targetDate: new Date(`${data.targetDate}T00:00:00.000Z`), targetUnits: data.targetUnits, createdBy: actor.id }, select: { id: true, targetDate: true, targetUnits: true } });
      await this.audit.log({ actorId: actor.id, action: 'PRODUCTION_TARGET_CREATED', resourceType: 'production_target', resourceId: target.id, departmentId: actor.departmentId });
      return target;
    }
    if (slug === 'quality' && input.action === 'inspection') {
      this.require(actor, PERMISSIONS.QUALITY_INSPECT);
      const data = parse(schemas.inspection, body);
      const allowedLines = await this.lineWhere(actor, PERMISSIONS.QUALITY_INSPECT);
      const line = await this.prisma.productionLine.findFirst({ where: { id: data.productionLineId, ...allowedLines }, select: { id: true } });
      if (!line) throw new ForbiddenException('Production line is outside your scope');
      const row = await this.prisma.inspection.create({ data: { ...data, checklistJson: {}, inspectorId: actor.id, createdBy: actor.id }, select: { id: true, batchCode: true, result: true, inspectedAt: true } });
      await this.audit.log({ actorId: actor.id, action: 'QUALITY_INSPECTION_CREATED', resourceType: 'inspection', resourceId: row.id, departmentId: actor.departmentId });
      return row;
    }
    if (slug === 'quality' && input.action === 'defect') {
      this.require(actor, PERMISSIONS.QUALITY_MANAGE);
      const data = parse(schemas.defect, body);
      const scope = await this.lineWhere(actor, PERMISSIONS.QUALITY_MANAGE);
      const inspection = await this.prisma.inspection.findFirst({ where: { id: data.inspectionId, deletedAt: null, productionLine: { is: scope } }, select: { id: true } });
      if (!inspection) throw new ForbiddenException('Inspection is outside your scope');
      const row = await this.prisma.defect.create({ data: { ...data, createdBy: actor.id }, select: { id: true, category: true, severity: true, quantity: true } });
      await this.audit.log({ actorId: actor.id, action: 'QUALITY_DEFECT_RECORDED', resourceType: 'defect', resourceId: row.id, departmentId: actor.departmentId });
      return row;
    }
    if (slug === 'operations' && input.action === 'inventory') {
      this.require(actor, PERMISSIONS.OPERATIONS_MANAGE);
      const data = parse(schemas.inventory, body);
      const row = await this.prisma.inventoryItem.create({ data: { ...data, createdBy: actor.id }, select: { id: true, sku: true, name: true, quantity: true, reorderLevel: true } });
      await this.audit.log({ actorId: actor.id, action: 'INVENTORY_ITEM_CREATED', resourceType: 'inventory_item', resourceId: row.id, departmentId: actor.departmentId });
      return row;
    }
    if (slug === 'operations' && input.action === 'purchase-order') {
      this.require(actor, PERMISSIONS.OPERATIONS_MANAGE);
      const data = parse(schemas.purchaseOrder, body);
      const vendor = await this.prisma.vendor.findFirst({ where: { id: data.vendorId, deletedAt: null }, select: { id: true } });
      if (!vendor) throw new BadRequestException('Choose a valid vendor');
      const row = await this.prisma.purchaseOrder.create({ data: { ...data, expectedDate: data.expectedDate ? new Date(`${data.expectedDate}T00:00:00.000Z`) : null, totalAmount: data.totalAmount, createdBy: actor.id }, select: { id: true, poNumber: true, totalAmount: true, status: true } });
      await this.audit.log({ actorId: actor.id, action: 'PURCHASE_ORDER_CREATED', resourceType: 'purchase_order', resourceId: row.id, departmentId: actor.departmentId });
      return row;
    }
    if (slug === 'accounts' && input.action === 'invoice') {
      this.require(actor, PERMISSIONS.ACCOUNTS_MANAGE);
      const data = parse(schemas.invoice, body);
      if (new Date(data.dueDate) < new Date(data.issueDate)) throw new BadRequestException('Due date must be on or after issue date');
      const row = await this.prisma.invoice.create({ data: { ...data, issueDate: new Date(`${data.issueDate}T00:00:00.000Z`), dueDate: new Date(`${data.dueDate}T00:00:00.000Z`), createdBy: actor.id }, select: { id: true, invoiceNumber: true, customerName: true, amount: true, status: true } });
      await this.audit.log({ actorId: actor.id, action: 'INVOICE_CREATED', resourceType: 'invoice', resourceId: row.id, departmentId: actor.departmentId });
      return row;
    }
    if (slug === 'accounts' && input.action === 'expense') {
      this.require(actor, actor.grants[PERMISSIONS.ACCOUNTS_VIEW] ? PERMISSIONS.ACCOUNTS_VIEW : PERMISSIONS.ACCOUNTS_MANAGE);
      const data = parse(schemas.expense, body);
      const row = await this.prisma.expense.create({ data: { ...data, submittedBy: actor.id, expenseDate: new Date(`${data.expenseDate}T00:00:00.000Z`), createdBy: actor.id }, select: { id: true, category: true, amount: true, status: true } });
      await this.audit.log({ actorId: actor.id, action: 'EXPENSE_SUBMITTED', resourceType: 'expense', resourceId: row.id, departmentId: actor.departmentId });
      return row;
    }
    if (slug === 'accounts' && input.action === 'payroll') {
      this.require(actor, PERMISSIONS.PAYROLL_PROCESS);
      const data = parse(schemas.payroll, body);
      const periodStart = new Date(`${data.periodStart}T00:00:00.000Z`);
      const periodEnd = new Date(`${data.periodEnd}T00:00:00.000Z`);
      if (periodEnd < periodStart) throw new BadRequestException('Payroll period end must be on or after its start');
      const encryptionKey = this.config.get<string>('APP_ENCRYPTION_KEY');
      if (!encryptionKey) throw new BadRequestException('Payroll encryption is not configured');
      const payroll = await this.prisma.payrollRun.create({
        data: {
          periodLabel: data.periodLabel,
          periodStart,
          periodEnd,
          totalAmountEnc: encryptSensitiveField(String(data.totalAmount), encryptionKey),
          employeeCount: data.employeeCount,
          status: 'PROCESSED',
          processedAt: new Date(),
          createdBy: actor.id,
        },
        select: { id: true, periodLabel: true, periodStart: true, periodEnd: true, employeeCount: true, status: true, processedAt: true },
      });
      await this.audit.log({ actorId: actor.id, action: 'PAYROLL_RUN_PROCESSED', resourceType: 'payroll_run', resourceId: payroll.id, departmentId: actor.departmentId, metadata: { periodLabel: data.periodLabel, employeeCount: data.employeeCount } });
      return payroll;
    }
    throw new BadRequestException('This action is not available for the selected workspace');
  }

  async update(actor: AuthActor, rawSlug: string, id: string, body: unknown) {
    const slug = this.module(rawSlug);
    const action = (body as { action?: unknown }).action;
    if (slug === 'production' && action === 'status') {
      this.require(actor, PERMISSIONS.PRODUCTION_MANAGE);
      const data = parse(schemas.status, body);
      const scope = await this.lineWhere(actor, PERMISSIONS.PRODUCTION_MANAGE);
      const line = await this.prisma.productionLine.findFirst({ where: { id, ...scope }, select: { id: true, status: true } });
      if (!line) throw new NotFoundException('Production line not found');
      const updated = await this.prisma.productionLine.update({ where: { id }, data: { status: data.status as ProductionLineStatus }, select: { id: true, status: true } });
      await this.audit.log({ actorId: actor.id, action: 'PRODUCTION_LINE_STATUS_UPDATED', resourceType: 'production_line', resourceId: id, departmentId: actor.departmentId, before: { status: line.status }, after: { status: data.status } });
      return updated;
    }
    if (slug === 'quality' && action === 'resolve-defect') {
      this.require(actor, PERMISSIONS.QUALITY_MANAGE);
      const data = parse(schemas.defectResolve, body);
      const scope = await this.lineWhere(actor, PERMISSIONS.QUALITY_MANAGE);
      const defect = await this.prisma.defect.findFirst({ where: { id, deletedAt: null, inspection: { is: { productionLine: { is: scope } } } }, select: { id: true, resolvedAt: true } });
      if (!defect) throw new NotFoundException('Defect not found');
      const updated = await this.prisma.defect.update({ where: { id }, data: { correctiveAction: data.correctiveAction, resolvedAt: new Date() }, select: { id: true, resolvedAt: true, correctiveAction: true } });
      await this.audit.log({ actorId: actor.id, action: 'QUALITY_DEFECT_RESOLVED', resourceType: 'defect', resourceId: id, departmentId: actor.departmentId });
      return updated;
    }
    if (slug === 'accounts' && action === 'invoice-status') {
      this.require(actor, PERMISSIONS.ACCOUNTS_MANAGE);
      const data = parse(schemas.invoiceStatus, body);
      const where = await this.financeWhere(actor, PERMISSIONS.ACCOUNTS_MANAGE);
      const invoice = await this.prisma.invoice.findFirst({ where: { id, ...where }, select: { id: true, status: true } });
      if (!invoice) throw new NotFoundException('Invoice not found');
      const updated = await this.prisma.invoice.update({ where: { id }, data: { status: data.status }, select: { id: true, status: true } });
      await this.audit.log({ actorId: actor.id, action: 'INVOICE_STATUS_UPDATED', resourceType: 'invoice', resourceId: id, departmentId: actor.departmentId, before: { status: invoice.status }, after: { status: data.status } });
      return updated;
    }
    throw new BadRequestException('This action is not available for the selected workspace');
  }
}
