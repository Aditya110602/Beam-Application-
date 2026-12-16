import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module';
import { CeoModule } from '../ceo/ceo.module';
import { HrModule } from '../hr/hr.module';
import { OperationsModule } from '../operations/operations.module';
import { ProductionModule } from '../production/production.module';
import { QualityModule } from '../quality/quality.module';
import { RndModule } from '../rnd/rnd.module';
import { TasksModule } from '../tasks/tasks.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [
    TasksModule,
    ProductionModule,
    CeoModule,
    RndModule,
    HrModule,
    AccountsModule,
    OperationsModule,
    QualityModule,
  ],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
