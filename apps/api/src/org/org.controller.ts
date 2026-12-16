import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  createDepartmentSchema,
  createDesignationSchema,
  createReportingLineSchema,
  PERMISSIONS,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { OrgService, updateUserRoleSchema } from './org.service';

@ApiTags('Organization')
@ApiBearerAuth()
@Controller('org')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class OrgController {
  constructor(private readonly orgService: OrgService) {}

  @Get('users')
  @RequirePolicy(PERMISSIONS.USER_VIEW)
  listUsers(@CurrentUser() actor: AuthActor) {
    return this.orgService.listScopedUsers(actor);
  }

  @Get('users/:id')
  @RequirePolicy(PERMISSIONS.USER_VIEW)
  getUser(@CurrentUser() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.getUserById(actor, id);
  }

  @Post('users/:id/role')
  @RequirePolicy(PERMISSIONS.ROLE_MANAGE)
  changeRole(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateUserRoleSchema)) body: z.infer<typeof updateUserRoleSchema>,
  ) {
    return this.orgService.changeUserRole(actor, id, body.roleId);
  }

  @Post('users/:id/deactivate')
  @RequirePolicy(PERMISSIONS.USER_DEACTIVATE)
  deactivate(@CurrentUser() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.orgService.deactivateUser(actor, id);
  }

  @Get('departments')
  listDepartments() {
    return this.orgService.listDepartments();
  }

  @Post('departments')
  @RequirePolicy(PERMISSIONS.DEPT_MANAGE)
  createDepartment(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createDepartmentSchema))
    body: z.infer<typeof createDepartmentSchema>,
  ) {
    return this.orgService.createDepartment(actor, body);
  }

  @Get('designations')
  listDesignations(@Query('departmentId') departmentId?: string) {
    return this.orgService.listDesignations(departmentId);
  }

  @Post('designations')
  @RequirePolicy(PERMISSIONS.DEPT_MANAGE)
  createDesignation(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createDesignationSchema))
    body: z.infer<typeof createDesignationSchema>,
  ) {
    return this.orgService.createDesignation(actor, body);
  }

  @Post('reporting-lines')
  @RequirePolicy(PERMISSIONS.REPORTING_MANAGE)
  createReportingLine(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createReportingLineSchema))
    body: z.infer<typeof createReportingLineSchema>,
  ) {
    return this.orgService.createReportingLine(actor, body);
  }
}
