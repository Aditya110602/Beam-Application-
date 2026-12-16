import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  PERMISSIONS,
  scoreContextSchema,
  scoreDisputeSchema,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { PerformanceService } from './performance.service';

@ApiTags('Performance')
@ApiBearerAuth()
@Controller('performance')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class PerformanceController {
  constructor(private readonly performanceService: PerformanceService) {}

  @Get('snapshots')
  @RequirePolicy(PERMISSIONS.PERFORMANCE_VIEW)
  list(@CurrentUser() actor: AuthActor) {
    return this.performanceService.listScopedSnapshots(actor);
  }

  @Get('leaderboard')
  @RequirePolicy(PERMISSIONS.PERFORMANCE_VIEW)
  leaderboard(@CurrentUser() actor: AuthActor) {
    return this.performanceService.getOptInTeamLeaderboard(actor);
  }

  @Post('snapshots/recompute')
  @RequirePolicy(PERMISSIONS.REPORT_VIEW, { minScope: 'department' })
  recompute(@CurrentUser() actor: AuthActor) {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    return this.performanceService.runNightlySnapshotJob(start, end, actor.id);
  }

  @Post('disputes')
  @RequirePolicy(PERMISSIONS.PERFORMANCE_DISPUTE)
  dispute(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(scoreDisputeSchema))
    body: z.infer<typeof scoreDisputeSchema>,
  ) {
    return this.performanceService.submitDispute(actor, body.snapshotId, body.reason);
  }

  @Patch('snapshots/:id/context')
  @RequirePolicy(PERMISSIONS.PERFORMANCE_CONTEXT)
  addContext(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(scoreContextSchema))
    body: z.infer<typeof scoreContextSchema>,
  ) {
    return this.performanceService.addManagerContext(actor, id, body.managerContext);
  }
}
