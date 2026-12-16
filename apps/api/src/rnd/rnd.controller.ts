import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createEvaluationSchema,
  createProjectSchema,
  createSprintSchema,
  PERMISSIONS,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { RndService } from './rnd.service';

@ApiTags('R&D')
@ApiBearerAuth()
@Controller('rnd')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class RndController {
  constructor(private readonly rndService: RndService) {}

  @Get('workspace')
  @RequirePolicy(PERMISSIONS.RND_PROJECT_VIEW)
  workspace(@CurrentUser() actor: AuthActor) {
    return this.rndService.getWorkspace(actor);
  }

  @Post('projects')
  @RequirePolicy(PERMISSIONS.RND_PROJECT_MANAGE)
  createProject(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createProjectSchema))
    body: z.infer<typeof createProjectSchema>,
  ) {
    return this.rndService.createProject(actor, body);
  }

  @Post('sprints')
  @RequirePolicy(PERMISSIONS.RND_PROJECT_MANAGE)
  createSprint(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createSprintSchema))
    body: z.infer<typeof createSprintSchema>,
  ) {
    return this.rndService.createSprint(actor, body);
  }

  @Post('evaluations')
  @RequirePolicy(PERMISSIONS.TASK_EVALUATE)
  evaluate(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createEvaluationSchema))
    body: z.infer<typeof createEvaluationSchema>,
  ) {
    return this.rndService.evaluateTask(actor, body);
  }
}
