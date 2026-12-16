import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { createInspectionSchema, PERMISSIONS } from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { QualityService } from './quality.service';

const resolveSchema = z.object({ correctiveAction: z.string().trim().min(3).max(1000) });

@ApiTags('Quality')
@ApiBearerAuth()
@Controller('quality')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class QualityController {
  constructor(private readonly qualityService: QualityService) {}

  @Get('overview')
  @RequirePolicy(PERMISSIONS.QUALITY_INSPECT)
  overview(@CurrentUser() actor: AuthActor) {
    return this.qualityService.getOverview(actor);
  }

  @Post('inspections')
  @RequirePolicy(PERMISSIONS.QUALITY_INSPECT)
  createInspection(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createInspectionSchema))
    body: z.infer<typeof createInspectionSchema>,
  ) {
    return this.qualityService.createInspection(actor, body);
  }

  @Post('defects/:id/resolve')
  @RequirePolicy(PERMISSIONS.QUALITY_MANAGE)
  resolveDefect(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resolveSchema)) body: z.infer<typeof resolveSchema>,
  ) {
    return this.qualityService.resolveDefect(actor, id, body.correctiveAction);
  }
}
