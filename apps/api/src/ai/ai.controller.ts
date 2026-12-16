import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { aiQuerySchema, PERMISSIONS } from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { AiService } from './ai.service';

@ApiTags('AI')
@ApiBearerAuth()
@Controller('ai')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('query')
  @RequirePolicy(PERMISSIONS.AI_QUERY)
  query(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(aiQuerySchema)) body: z.infer<typeof aiQuerySchema>,
  ) {
    return this.aiService.query(actor, body);
  }

  @Get('history')
  @RequirePolicy(PERMISSIONS.AI_QUERY)
  history(@CurrentUser() actor: AuthActor) {
    return this.aiService.getHistory(actor);
  }
}
