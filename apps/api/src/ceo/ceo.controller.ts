import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@orgflow/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { CeoService } from './ceo.service';

@ApiTags('CEO')
@ApiBearerAuth()
@Controller('ceo')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class CeoController {
  constructor(private readonly ceoService: CeoService) {}

  @Get('overview')
  @RequirePolicy(PERMISSIONS.REPORT_VIEW, {
    minScope: 'company',
    sensitiveAuditAction: 'CEO_DASHBOARD_VIEWED',
  })
  overview(@CurrentUser() actor: AuthActor, @Query('days') days?: string) {
    return this.ceoService.getOverview(actor, days ? Number(days) : 30);
  }

  @Get('departments/:id/drilldown')
  @RequirePolicy(PERMISSIONS.REPORT_VIEW, {
    minScope: 'company',
    sensitiveAuditAction: 'CEO_DEPT_DRILLDOWN_VIEWED',
  })
  drilldown(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ceoService.drillDownDepartment(actor, id);
  }

  @Get('export')
  @RequirePolicy(PERMISSIONS.REPORT_EXPORT, {
    minScope: 'company',
    sensitiveAuditAction: 'CEO_REPORT_EXPORT_REQUESTED',
  })
  exportCsv(@CurrentUser() actor: AuthActor, @Query('days') days?: string) {
    return this.ceoService.exportReportCsv(actor, days ? Number(days) : 30);
  }
}
