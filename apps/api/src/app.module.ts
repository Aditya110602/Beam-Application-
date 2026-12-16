import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountsModule } from './accounts/accounts.module';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CeoModule } from './ceo/ceo.module';
import { validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { HrModule } from './hr/hr.module';
import { MailModule } from './mail/mail.module';
import { OperationsModule } from './operations/operations.module';
import { OrgModule } from './org/org.module';
import { PolicyModule } from './policy/policy.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductionModule } from './production/production.module';
import { QualityModule } from './quality/quality.module';
import { RndModule } from './rnd/rnd.module';
import { TasksModule } from './tasks/tasks.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: (config.get<number>('RATE_LIMIT_TTL_SECONDS') ?? 60) * 1000,
          limit: config.get<number>('RATE_LIMIT_MAX') ?? 100,
        },
      ],
    }),
    PrismaModule,
    AuditModule,
    MailModule,
    PolicyModule,
    AuthModule,
    UsersModule,
    OrgModule,
    AdminModule,
    TasksModule,
    ProductionModule,
    CeoModule,
    RndModule,
    HrModule,
    AccountsModule,
    OperationsModule,
    QualityModule,
    AiModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
