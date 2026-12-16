import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  manualTimeCorrectionSchema,
  PERMISSIONS,
  startTimerSchema,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { TimeLogsService } from './time-logs.service';

const reviewSchema = z.object({ approved: z.boolean() });

@ApiTags('TimeLogs')
@ApiBearerAuth()
@Controller('time-logs')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class TimeLogsController {
  constructor(private readonly timeLogsService: TimeLogsService) {}

  @Get()
  @RequirePolicy(PERMISSIONS.TIME_LOG)
  list(@CurrentUser() actor: AuthActor) {
    return this.timeLogsService.listScopedTimeLogs(actor);
  }

  @Get('active')
  @RequirePolicy(PERMISSIONS.TIME_LOG)
  active(@CurrentUser() actor: AuthActor) {
    return this.timeLogsService.getActiveTimer(actor);
  }

  @Post('start')
  @RequirePolicy(PERMISSIONS.TIME_LOG)
  start(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(startTimerSchema)) body: z.infer<typeof startTimerSchema>,
  ) {
    return this.timeLogsService.startTimer(actor, body.taskId);
  }

  @Post('stop')
  @RequirePolicy(PERMISSIONS.TIME_LOG)
  stop(@CurrentUser() actor: AuthActor) {
    return this.timeLogsService.stopTimer(actor);
  }

  @Post('manual')
  @RequirePolicy(PERMISSIONS.TIME_LOG)
  manual(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(manualTimeCorrectionSchema))
    body: z.infer<typeof manualTimeCorrectionSchema>,
  ) {
    return this.timeLogsService.submitManualCorrection(actor, body);
  }

  @Post(':id/review')
  @RequirePolicy(PERMISSIONS.TIME_APPROVE)
  review(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reviewSchema)) body: z.infer<typeof reviewSchema>,
  ) {
    return this.timeLogsService.reviewManualCorrection(actor, id, body.approved);
  }
}
