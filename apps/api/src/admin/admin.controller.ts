import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  PERMISSIONS,
  SendTestEmailInput,
  sendTestEmailSchema,
  SmtpSettingsInput,
  smtpSettingsSchema,
  UpdateRolePermissionsInput,
  updateRolePermissionsSchema,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { MailService } from '../mail/mail.service';
import { PolicyGuard } from '../policy/policy.guard';
import { OdooService } from '../integrations/odoo.service';
import { AdminService } from './admin.service';

const toggleFlagSchema = z.object({ enabled: z.boolean() });

@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly mailService: MailService,
    private readonly odooService: OdooService,
  ) {}

  @Get('roles')
  @RequirePolicy(PERMISSIONS.USER_VIEW)
  listRoles() {
    return this.adminService.listRoles();
  }

  @Get('permissions')
  @RequirePolicy(PERMISSIONS.ROLE_MANAGE)
  listPermissions() {
    return this.adminService.listPermissions();
  }

  @Put('roles/:id/permissions')
  @RequirePolicy(PERMISSIONS.ROLE_MANAGE)
  updateRolePermissions(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateRolePermissionsSchema)) body: UpdateRolePermissionsInput,
  ) {
    return this.adminService.updateRolePermissions(actor, id, body);
  }

  @Get('smtp')
  @RequirePolicy(PERMISSIONS.SMTP_MANAGE)
  getSmtp() {
    return this.mailService.getSmtpSettings();
  }

  @Put('smtp')
  @RequirePolicy(PERMISSIONS.SMTP_MANAGE)
  saveSmtp(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(smtpSettingsSchema)) body: SmtpSettingsInput,
  ) {
    return this.mailService.saveSmtpSettings(actor, body);
  }

  @Post('smtp/test')
  @RequirePolicy(PERMISSIONS.SMTP_MANAGE)
  sendTestEmail(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(sendTestEmailSchema)) body: SendTestEmailInput,
  ) {
    return this.mailService.sendTestEmail(actor, body.recipient);
  }

  @Get('email-logs')
  @RequirePolicy(PERMISSIONS.SMTP_MANAGE)
  listEmailLogs(@Query('limit') limit?: string) {
    return this.mailService.listEmailLogs(limit ? Number(limit) : 50);
  }

  @Get('integrations/odoo')
  @RequirePolicy(PERMISSIONS.SYSTEM_HEALTH_VIEW)
  getOdooIntegrationStatus() {
    return this.odooService.getStatus();
  }

  @Post('integrations/odoo/test')
  @RequirePolicy(PERMISSIONS.SYSTEM_HEALTH_VIEW)
  testOdooIntegration() {
    return this.odooService.testConnection();
  }

  @Get('feature-flags')
  listFeatureFlags() {
    return this.adminService.listFeatureFlags();
  }

  @Patch('feature-flags/:key')
  @RequirePolicy(PERMISSIONS.SYSTEM_HEALTH_VIEW)
  setFeatureFlag(
    @CurrentUser() actor: AuthActor,
    @Param('key') key: string,
    @Body(new ZodValidationPipe(toggleFlagSchema)) body: z.infer<typeof toggleFlagSchema>,
  ) {
    return this.adminService.setFeatureFlag(actor, key, body.enabled);
  }

  @Get('health')
  @RequirePolicy(PERMISSIONS.SYSTEM_HEALTH_VIEW)
  health() {
    return this.adminService.getSystemHealth();
  }
}
