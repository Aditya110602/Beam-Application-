import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  PERMISSIONS,
  recordProductionOutputSchema,
  updateLineStatusSchema,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { ProductionService } from './production.service';

@ApiTags('Production')
@ApiBearerAuth()
@Controller('production')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class ProductionController {
  constructor(private readonly productionService: ProductionService) {}

  @Get('board')
  @RequirePolicy(PERMISSIONS.PRODUCTION_VIEW)
  board(
    @CurrentUser() actor: AuthActor,
    @Query('lineId') lineId?: string,
    @Query('shiftId') shiftId?: string,
  ) {
    return this.productionService.getBoard(actor, lineId, shiftId);
  }

  @Patch('lines/:id/status')
  @RequirePolicy(PERMISSIONS.PRODUCTION_MANAGE)
  updateLineStatus(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateLineStatusSchema))
    body: z.infer<typeof updateLineStatusSchema>,
  ) {
    return this.productionService.updateLineStatus(actor, id, body.status);
  }

  @Post('output')
  @RequirePolicy(PERMISSIONS.PRODUCTION_VIEW)
  recordOutput(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(recordProductionOutputSchema))
    body: z.infer<typeof recordProductionOutputSchema>,
  ) {
    return this.productionService.recordOutput(actor, body);
  }
}
