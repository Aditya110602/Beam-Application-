import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createExpenseSchema,
  createInvoiceSchema,
  createPayrollRunSchema,
  PERMISSIONS,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { AccountsService } from './accounts.service';

const reviewExpenseSchema = z.object({ approved: z.boolean() });

@ApiTags('Accounts')
@ApiBearerAuth()
@Controller('accounts')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get('overview')
  @RequirePolicy(PERMISSIONS.ACCOUNTS_VIEW, { sensitiveAuditAction: 'ACCOUNTS_OVERVIEW_VIEWED' })
  overview(@CurrentUser() actor: AuthActor) {
    return this.accountsService.getOverview(actor);
  }

  @Post('invoices')
  @RequirePolicy(PERMISSIONS.ACCOUNTS_MANAGE)
  createInvoice(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createInvoiceSchema))
    body: z.infer<typeof createInvoiceSchema>,
  ) {
    return this.accountsService.createInvoice(actor, body);
  }

  @Post('expenses')
  @RequirePolicy(PERMISSIONS.ACCOUNTS_MANAGE)
  createExpense(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createExpenseSchema))
    body: z.infer<typeof createExpenseSchema>,
  ) {
    return this.accountsService.createExpense(actor, body);
  }

  @Post('expenses/:id/review')
  @RequirePolicy(PERMISSIONS.ACCOUNTS_MANAGE)
  reviewExpense(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reviewExpenseSchema)) body: z.infer<typeof reviewExpenseSchema>,
  ) {
    return this.accountsService.approveExpense(actor, id, body.approved);
  }

  @Post('payroll')
  @RequirePolicy(PERMISSIONS.PAYROLL_PROCESS, { sensitiveAuditAction: 'PAYROLL_PROCESSED' })
  createPayroll(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createPayrollRunSchema))
    body: z.infer<typeof createPayrollRunSchema>,
  ) {
    return this.accountsService.createPayrollRun(actor, body);
  }
}
