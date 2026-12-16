import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@orgflow/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { AuthActor } from '../common/types/auth-context';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PolicyGuard } from '../policy/policy.guard';
import { PolicyService } from '../policy/policy.service';
import { AuditService } from './audit.service';

@ApiTags('Audit')
@ApiBearerAuth()
@Controller('audit-logs')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class AuditController {
  constructor(
    private readonly auditService: AuditService,
    private readonly policyService: PolicyService,
  ) {}

  @Get()
  @RequirePolicy(PERMISSIONS.AUDIT_VIEW, { sensitiveAuditAction: 'AUDIT_LOG_VIEWED' })
  async list(
    @CurrentUser() actor: AuthActor,
    @Query('action') action?: string,
    @Query('resourceType') resourceType?: string,
    @Query('limit') limit?: string,
  ) {
    const scope = this.policyService.getScope(actor, PERMISSIONS.AUDIT_VIEW);
    const departmentId = scope === 'company' ? undefined : actor.departmentId;
    return this.auditService.findScoped({
      departmentId,
      action,
      resourceType,
      limit: limit ? Number(limit) : 50,
    });
  }
}
