import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import {
  addTaskCommentSchema,
  CreateTaskInput,
  createTaskSchema,
  PERMISSIONS,
  UpdateTaskInput,
  updateTaskSchema,
} from '@orgflow/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePolicy } from '../common/decorators/require-policy.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { PolicyGuard } from '../policy/policy.guard';
import { TasksService } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth()
@Controller('tasks')
@UseGuards(JwtAuthGuard, PolicyGuard)
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @RequirePolicy(PERMISSIONS.TASK_VIEW)
  list(
    @CurrentUser() actor: AuthActor,
    @Query('status') status?: TaskStatus,
    @Query('projectId') projectId?: string,
    @Query('assigneeId') assigneeId?: string,
  ) {
    return this.tasksService.listTasks(actor, { status, projectId, assigneeId });
  }

  @Get(':id')
  @RequirePolicy(PERMISSIONS.TASK_VIEW)
  getOne(@CurrentUser() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasksService.getTask(actor, id);
  }

  @Post()
  @RequirePolicy(PERMISSIONS.TASK_CREATE)
  create(
    @CurrentUser() actor: AuthActor,
    @Body(new ZodValidationPipe(createTaskSchema)) body: CreateTaskInput,
  ) {
    return this.tasksService.createTask(actor, body);
  }

  @Patch(':id')
  @RequirePolicy(PERMISSIONS.TASK_VIEW)
  update(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateTaskSchema)) body: UpdateTaskInput,
  ) {
    return this.tasksService.updateTask(actor, id, body);
  }

  @Post(':id/comments')
  @RequirePolicy(PERMISSIONS.TASK_VIEW)
  comment(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(addTaskCommentSchema))
    body: z.infer<typeof addTaskCommentSchema>,
  ) {
    return this.tasksService.addComment(actor, id, body.body);
  }

  @Delete(':id')
  @RequirePolicy(PERMISSIONS.TASK_CREATE)
  remove(@CurrentUser() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasksService.softDeleteTask(actor, id);
  }
}
