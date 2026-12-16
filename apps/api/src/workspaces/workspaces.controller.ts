import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthActor } from '../common/types/auth-context';
import { WorkspacesService } from './workspaces.service';

@ApiTags('Workspaces')
@ApiBearerAuth()
@Controller('workspaces')
@UseGuards(JwtAuthGuard)
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get(':slug')
  get(@CurrentUser() actor: AuthActor, @Param('slug') slug: string) {
    return this.workspaces.get(actor, slug);
  }

  @Post(':slug')
  create(@CurrentUser() actor: AuthActor, @Param('slug') slug: string, @Body() body: unknown) {
    return this.workspaces.create(actor, slug, body);
  }

  @Patch(':slug/:id')
  update(@CurrentUser() actor: AuthActor, @Param('slug') slug: string, @Param('id') id: string, @Body() body: unknown) {
    return this.workspaces.update(actor, slug, id, body);
  }
}
