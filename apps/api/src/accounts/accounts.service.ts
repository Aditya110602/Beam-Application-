import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ExpenseStatus, InvoiceStatus, PayrollStatus } from '@prisma/client';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { decryptSensitiveField, encryptSensitiveField } from '../config/crypto.util';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  private get encryptionKey(): string {
    return this.configService.getOrThrow<string>('APP_ENCRYPTION_KEY');
  }

  async getOverview(actor: AuthActor) {
    this.policyService.assertPermission(actor, PERMISSIONS.ACCOUNTS_VIEW);
    const canViewPayroll = this.policyService.hasPermission(actor, PERMISSIONS.PAYROLL_VIEW);

    const [invoices, expenses, payrollRuns] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { deletedAt: null },
        orderBy: { issueDate: 'desc' },
        take: 100,
      }),
      this.prisma.expense.findMany({
        where: { deletedAt: null },
        orderBy: { expenseDate: 'desc' },
        take: 100,
        include: { submitter: { select: { id: true, fullName: true } } },
      }),
      canViewPayroll
        ? this.prisma.payrollRun.findMany({
            where: { deletedAt: null },
            orderBy: { periodEnd: 'desc' },
            take: 24,
          })
        : Promise.resolve([]),
    ]);

    const payrollSummary = payrollRuns.map((p) => {
      let decryptedAmount: number | null = null;
      try {
        decryptedAmount = Number(decryptSensitiveField(p.totalAmountEnc, this.encryptionKey));
      } catch {
        decryptedAmount = null;
      }
      return {
        id: p.id,
        periodLabel: p.periodLabel,
        periodStart: p.periodStart,
        periodEnd: p.periodEnd,
        employeeCount: p.employeeCount,
        status: p.status,
        totalAmount: decryptedAmount,
        processedAt: p.processedAt,
      };
    });

    const totalInvoiced = invoices.reduce((s, i) => s + Number(i.amount), 0);
    const totalPaid = invoices
      .filter((i) => i.status === 'PAID')
      .reduce((s, i) => s + Number(i.amount), 0);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);

    return {
      summary: { totalInvoiced, totalPaid, totalExpenses },
      invoices,
      expenses,
      payrollRuns: payrollSummary,
      canViewPayroll,
    };
  }

  async createInvoice(
    actor: AuthActor,
    input: {
      invoiceNumber: string;
      customerName: string;
      issueDate: string;
      dueDate: string;
      amount: number;
      currency: string;
      notes?: string;
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.ACCOUNTS_MANAGE);
    const invoice = await this.prisma.invoice.create({
      data: {
        invoiceNumber: input.invoiceNumber,
        customerName: input.customerName,
        issueDate: new Date(input.issueDate),
        dueDate: new Date(input.dueDate),
        amount: input.amount,
        currency: input.currency,
        status: InvoiceStatus.SENT,
        notes: input.notes ?? null,
        createdBy: actor.id,
      },
    });
    await this.auditService.log({
      actorId: actor.id,
      action: 'ACCOUNTS_INVOICE_CREATED',
      resourceType: 'invoice',
      resourceId: invoice.id,
      departmentId: actor.departmentId,
    });
    return invoice;
  }

  async createExpense(
    actor: AuthActor,
    input: {
      category: string;
      description: string;
      amount: number;
      currency: string;
      expenseDate: string;
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.ACCOUNTS_MANAGE);
    return this.prisma.expense.create({
      data: {
        submittedBy: actor.id,
        category: input.category,
        description: input.description,
        amount: input.amount,
        currency: input.currency,
        expenseDate: new Date(input.expenseDate),
        status: ExpenseStatus.SUBMITTED,
        createdBy: actor.id,
      },
    });
  }

  async approveExpense(actor: AuthActor, expenseId: string, approved: boolean) {
    this.policyService.assertPermission(actor, PERMISSIONS.ACCOUNTS_MANAGE);
    const exp = await this.prisma.expense.findFirst({ where: { id: expenseId, deletedAt: null } });
    if (!exp) throw new NotFoundException('Expense not found');

    const updated = await this.prisma.expense.update({
      where: { id: expenseId },
      data: { status: approved ? ExpenseStatus.APPROVED : ExpenseStatus.REJECTED },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: approved ? 'ACCOUNTS_EXPENSE_APPROVED' : 'ACCOUNTS_EXPENSE_REJECTED',
      resourceType: 'expense',
      resourceId: expenseId,
      departmentId: actor.departmentId,
    });
    return updated;
  }

  async createPayrollRun(
    actor: AuthActor,
    input: {
      periodLabel: string;
      periodStart: string;
      periodEnd: string;
      totalAmount: number;
      employeeCount: number;
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.PAYROLL_PROCESS);
    const encryptedTotal = encryptSensitiveField(String(input.totalAmount), this.encryptionKey);

    const run = await this.prisma.payrollRun.create({
      data: {
        periodLabel: input.periodLabel,
        periodStart: new Date(input.periodStart),
        periodEnd: new Date(input.periodEnd),
        totalAmountEnc: encryptedTotal,
        employeeCount: input.employeeCount,
        status: PayrollStatus.PROCESSED,
        processedAt: new Date(),
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'PAYROLL_RUN_PROCESSED',
      resourceType: 'payroll_run',
      resourceId: run.id,
      departmentId: actor.departmentId,
      metadata: { periodLabel: input.periodLabel, employeeCount: input.employeeCount },
    });

    return {
      id: run.id,
      periodLabel: run.periodLabel,
      employeeCount: run.employeeCount,
      status: run.status,
      processedAt: run.processedAt,
    };
  }
}
