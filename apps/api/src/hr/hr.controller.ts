import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { createLeaveRequestSchema, PERMISSIONS } from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { HrService } from './hr.service';

const reviewLeaveSchema = z.object({ approved: z.boolean() });

@ApiTags('HR')
@ApiBearerAuth()
@Controller('hr')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class HrController {
  constructor(private readonly hrService: HrService) {}

  @Get('overview')
  @RequirePolicy(PERMISSIONS.ATTENDANCE_VIEW, { sensitiveAuditAction: 'HR_OVERVIEW_VIEWED' })
  overview(@CurrentUser() actor: AuthActor) {
    return this.hrService.getOverview(actor);
  }

  @Post('attendance/check-in')
  @RequirePolicy(PERMISSIONS.ATTENDANCE_VIEW)
  checkIn(@CurrentUser() actor: AuthActor) {
    return this.hrService.checkIn(actor);
  }

  @Post('attendance/check-out')
  @RequirePolicy(PERMISSIONS.ATTENDANCE_VIEW)
  checkOut(@CurrentUser() actor: AuthActor) {
    return this.hrService.checkOut(actor);
  }

  @Post('leaves')
  @RequirePolicy(PERMISSIONS.ATTENDANCE_VIEW)
  requestLeave(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createLeaveRequestSchema))
    body: z.infer<typeof createLeaveRequestSchema>,
  ) {
    return this.hrService.requestLeave(actor, body);
  }

  @Post('leaves/:id/review')
  @RequirePolicy(PERMISSIONS.LEAVE_MANAGE)
  reviewLeave(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reviewLeaveSchema)) body: z.infer<typeof reviewLeaveSchema>,
  ) {
    return this.hrService.reviewLeave(actor, id, body.approved);
  }
}
