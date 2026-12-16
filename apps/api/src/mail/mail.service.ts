import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailStatus } from '@prisma/client';
import { Queue } from 'bullmq';
import * as nodemailer from 'nodemailer';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { decryptSensitiveField, encryptSensitiveField } from '../config/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { MailTemplateName, renderMailTemplate } from './mail.templates';

export interface EnqueueMailInput {
  recipient: string;
  template: MailTemplateName;
  variables: Record<string, string | number>;
  createdBy?: string | null;
}

export interface EmailJobPayload {
  emailLogId: string;
  recipient: string;
  subject: string;
  html: string;
  text: string;
}

export const EMAIL_QUEUE_NAME = 'email-queue';

@Injectable()
export class MailService implements OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private queue: Queue<EmailJobPayload> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  private get encryptionKey(): string {
    return this.configService.getOrThrow<string>('APP_ENCRYPTION_KEY');
  }

  private getQueue(): Queue<EmailJobPayload> {
    if (!this.queue) {
      const redisUrl = this.configService.get<string>('REDIS_URL') ?? 'redis://localhost:6379';
      this.queue = new Queue<EmailJobPayload>(EMAIL_QUEUE_NAME, {
        connection: { url: redisUrl },
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 200,
          removeOnFail: 500,
        },
      });
    }
    return this.queue;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.queue) {
      await this.queue.close();
      this.queue = null;
    }
  }

  async sendTotpSetup(input: {
    recipient: string;
    fullName: string;
    secret: string;
    otpauthUrl: string;
    createdBy: string;
  }): Promise<{ sent: boolean; error?: string }> {
    const rendered = renderMailTemplate('totp_setup', {
      fullName: input.fullName,
      secret: input.secret,
      otpauthUrl: input.otpauthUrl,
    });
    const logRow = await this.prisma.emailLog.create({
      data: {
        recipient: input.recipient,
        template: 'totp_setup',
        subject: rendered.subject,
        status: EmailStatus.QUEUED,
        attempts: 0,
        createdBy: input.createdBy,
      },
    });

    try {
      await this.sendDirect({
        recipient: input.recipient,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
      await this.prisma.emailLog.update({
        where: { id: logRow.id },
        data: { status: EmailStatus.SENT, attempts: 1, sentAt: new Date() },
      });
      return { sent: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery error';
      await this.prisma.emailLog.update({
        where: { id: logRow.id },
        data: { status: EmailStatus.FAILED, attempts: 1, errorMessage: msg },
      });
      this.logger.warn(`Failed to send Authenticator setup email to ${input.recipient}: ${msg}`);
      return { sent: false, error: msg };
    }
  }

  /**
   * Queues an email via BullMQ with exponential backoff and logs to email_log.
   * Never throws if Redis/SMTP is unavailable so user creation is never blocked.
   */
  async queueEmail(
    input: EnqueueMailInput,
  ): Promise<{ emailLogId: string; queued: boolean; error?: string }> {
    const rendered = renderMailTemplate(input.template, input.variables);

    const logRow = await this.prisma.emailLog.create({
      data: {
        recipient: input.recipient,
        template: input.template,
        subject: rendered.subject,
        status: EmailStatus.QUEUED,
        attempts: 0,
        createdBy: input.createdBy ?? null,
      },
    });

    try {
      await this.getQueue().add(
        input.template,
        {
          emailLogId: logRow.id,
          recipient: input.recipient,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        },
        {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
        },
      );
      return { emailLogId: logRow.id, queued: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Queue unavailable';
      this.logger.warn(`Failed to enqueue email ${logRow.id}: ${msg}`);
      await this.prisma.emailLog.update({
        where: { id: logRow.id },
        data: {
          status: EmailStatus.FAILED,
          errorMessage: msg,
        },
      });
      return { emailLogId: logRow.id, queued: false, error: msg };
    }
  }

  async resolveTransportConfig() {
    const active = await this.prisma.smtpSetting.findFirst({
      where: { isActive: true, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
    });

    if (active) {
      const pass = active.passwordEncrypted
        ? decryptSensitiveField(active.passwordEncrypted, this.encryptionKey)
        : undefined;
      return {
        host: active.host,
        port: active.port,
        secure: active.secure,
        auth:
          active.username && pass
            ? { user: active.username, pass }
            : undefined,
        fromAddress: active.fromAddress,
      };
    }

    const envUser = this.configService.get<string>('SMTP_USER');
    const envPass = this.configService.get<string>('SMTP_PASS');
    return {
      host: this.configService.get<string>('SMTP_HOST') ?? 'localhost',
      port: this.configService.get<number>('SMTP_PORT') ?? 1025,
      secure: this.configService.get<boolean>('SMTP_SECURE') ?? false,
      auth: envUser && envPass ? { user: envUser, pass: envPass } : undefined,
      fromAddress:
        this.configService.get<string>('SMTP_FROM') ??
        'OrgFlow Security <no-reply@orgflow.local>',
    };
  }

  async sendDirect(payload: {
    recipient: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<{ messageId: string }> {
    const cfg = await this.resolveTransportConfig();
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: cfg.auth,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
    });

    const info = await transporter.sendMail({
      from: cfg.fromAddress,
      to: payload.recipient,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });

    return { messageId: info.messageId };
  }

  async getSmtpSettings() {
    const active = await this.prisma.smtpSetting.findFirst({
      where: { isActive: true, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
    });
    if (!active) {
      return {
        host: this.configService.get<string>('SMTP_HOST') ?? 'localhost',
        port: this.configService.get<number>('SMTP_PORT') ?? 1025,
        secure: this.configService.get<boolean>('SMTP_SECURE') ?? false,
        username: this.configService.get<string>('SMTP_USER') ?? '',
        hasPassword: Boolean(this.configService.get<string>('SMTP_PASS')),
        fromAddress:
          this.configService.get<string>('SMTP_FROM') ??
          'OrgFlow Security <no-reply@orgflow.local>',
        source: 'environment',
      };
    }

    return {
      id: active.id,
      host: active.host,
      port: active.port,
      secure: active.secure,
      username: active.username ?? '',
      hasPassword: Boolean(active.passwordEncrypted),
      fromAddress: active.fromAddress,
      source: 'database',
      updatedAt: active.updatedAt,
    };
  }

  async saveSmtpSettings(
    actor: AuthActor,
    input: {
      host: string;
      port: number;
      secure: boolean;
      username?: string | null;
      password?: string | null;
      fromAddress: string;
    },
  ) {
    const existing = await this.prisma.smtpSetting.findFirst({
      where: { isActive: true, deletedAt: null },
    });

    const passwordEncrypted = input.password
      ? encryptSensitiveField(input.password, this.encryptionKey)
      : existing?.passwordEncrypted ?? null;

    await this.prisma.smtpSetting.updateMany({
      where: { isActive: true, deletedAt: null },
      data: { isActive: false },
    });

    const saved = await this.prisma.smtpSetting.create({
      data: {
        host: input.host,
        port: input.port,
        secure: input.secure,
        username: input.username ?? null,
        passwordEncrypted,
        fromAddress: input.fromAddress,
        isActive: true,
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'SMTP_SETTINGS_UPDATED',
      resourceType: 'smtp_settings',
      resourceId: saved.id,
      departmentId: actor.departmentId,
      after: {
        host: saved.host,
        port: saved.port,
        secure: saved.secure,
        fromAddress: saved.fromAddress,
      },
    });

    return this.getSmtpSettings();
  }

  async sendTestEmail(actor: AuthActor, recipient: string) {
    const rendered = renderMailTemplate('smtp_test', {
      timestampUtc: new Date().toISOString(),
    });
    const logRow = await this.prisma.emailLog.create({
      data: {
        recipient,
        template: 'smtp_test',
        subject: rendered.subject,
        status: EmailStatus.QUEUED,
        attempts: 1,
        createdBy: actor.id,
      },
    });

    try {
      const res = await this.sendDirect({
        recipient,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
      await this.prisma.emailLog.update({
        where: { id: logRow.id },
        data: { status: EmailStatus.SENT, sentAt: new Date() },
      });
      return { success: true, emailLogId: logRow.id, messageId: res.messageId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP send failed';
      await this.prisma.emailLog.update({
        where: { id: logRow.id },
        data: { status: EmailStatus.FAILED, errorMessage: msg },
      });
      return { success: false, emailLogId: logRow.id, error: msg };
    }
  }

  async listEmailLogs(limit = 50) {
    return this.prisma.emailLog.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }
}
