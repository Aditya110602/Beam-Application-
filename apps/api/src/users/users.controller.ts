import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CreateUserInput,
  PERMISSIONS,
  UpdateUserInput,
  createUserSchema,
  updateUserSchema,
} from '@orgflow/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Patch(':id')
  @RequirePolicy(PERMISSIONS.USER_UPDATE)
  update(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserInput,
  ) {
    return this.usersService.updateUser(actor, id, body);
  }

  @Get('roles')
  @RequirePolicy(PERMISSIONS.USER_CREATE)
  listAssignableRoles(@CurrentUser() actor: AuthActor) {
    return this.usersService.listAssignableRoles(actor);
  }

  @Get(':id/history')
  @RequirePolicy(PERMISSIONS.USER_VIEW)
  history(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.getAssignmentHistory(actor, id);
  }

  @Post()
  @RequirePolicy(PERMISSIONS.USER_CREATE)
  create(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createUserSchema)) body: CreateUserInput,
  ) {
    return this.usersService.createUser(actor, body);
  }
}
