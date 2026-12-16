import { Module } from '@nestjs/common';
import { PerformanceController } from './performance.controller';
import { PerformanceService } from './performance.service';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
import { TimeLogsController } from './time-logs.controller';
import { TimeLogsService } from './time-logs.service';

@Module({
  controllers: [TasksController, TimeLogsController, PerformanceController],
  providers: [TasksService, TimeLogsService, PerformanceService],
  exports: [TasksService, TimeLogsService, PerformanceService],
})
export class TasksModule {}
