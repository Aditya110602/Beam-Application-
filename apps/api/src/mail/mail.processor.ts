import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailStatus } from '@prisma/client';
import { Job, Worker } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { EMAIL_QUEUE_NAME, EmailJobPayload, MailService } from './mail.service';

@Injectable()
export class MailProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailProcessor.name);
  private worker: Worker<EmailJobPayload> | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  onModuleInit(): void {
    if (this.configService.get<string>('NODE_ENV') === 'test') {
      return;
    }

    const redisUrl = this.configService.get<string>('REDIS_URL') ?? 'redis://localhost:6379';
    this.worker = new Worker<EmailJobPayload>(
      EMAIL_QUEUE_NAME,
      async (job) => this.processJob(job),
      {
        connection: { url: redisUrl },
        concurrency: 4,
      },
    );

    this.worker.on('error', (err) => {
      this.logger.warn(`BullMQ email worker error: ${err.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }

  async processJob(job: Job<EmailJobPayload>): Promise<void> {
    const attemptNumber = job.attemptsMade + 1;
    const { emailLogId, recipient, subject, html, text } = job.data;

    try {
      await this.mailService.sendDirect({ recipient, subject, html, text });
      await this.prisma.emailLog.update({
        where: { id: emailLogId },
        data: {
          status: EmailStatus.SENT,
          attempts: attemptNumber,
          errorMessage: null,
          sentAt: new Date(),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery error';
      const maxAttempts = job.opts.attempts ?? 5;
      const isFinalFailure = attemptNumber >= maxAttempts;

      await this.prisma.emailLog.update({
        where: { id: emailLogId },
        data: {
          status: isFinalFailure ? EmailStatus.FAILED : EmailStatus.RETRYING,
          attempts: attemptNumber,
          errorMessage: msg,
        },
      });
      throw err;
    }
  }
}
