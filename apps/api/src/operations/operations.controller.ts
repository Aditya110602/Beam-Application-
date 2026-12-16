import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createInventoryItemSchema,
  createPurchaseOrderSchema,
  createVendorSchema,
  PERMISSIONS,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { OperationsService } from './operations.service';

@ApiTags('Operations')
@ApiBearerAuth()
@Controller('operations')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class OperationsController {
  constructor(private readonly operationsService: OperationsService) {}

  @Get('overview')
  @RequirePolicy(PERMISSIONS.OPERATIONS_VIEW)
  overview(@CurrentUser() actor: AuthActor) {
    return this.operationsService.getOverview(actor);
  }

  @Post('vendors')
  @RequirePolicy(PERMISSIONS.OPERATIONS_MANAGE)
  createVendor(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createVendorSchema)) body: z.infer<typeof createVendorSchema>,
  ) {
    return this.operationsService.createVendor(actor, body);
  }

  @Post('inventory')
  @RequirePolicy(PERMISSIONS.OPERATIONS_MANAGE)
  createInventory(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createInventoryItemSchema))
    body: z.infer<typeof createInventoryItemSchema>,
  ) {
    return this.operationsService.createInventoryItem(actor, body);
  }

  @Post('purchase-orders')
  @RequirePolicy(PERMISSIONS.OPERATIONS_MANAGE)
  createPo(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createPurchaseOrderSchema))
    body: z.infer<typeof createPurchaseOrderSchema>,
  ) {
    return this.operationsService.createPurchaseOrder(actor, body);
  }
}
