import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SYSTEM_ROLE_CODES } from '@orgflow/shared';
import { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import {
  POLICY_METADATA_KEY,
  PolicyRequirement,
} from '../common/decorators/require-policy.decorator';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from './policy.service';

@Injectable()
export class PolicyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.getAllAndOverride<PolicyRequirement | undefined>(
      POLICY_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requirement) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthActor }>();
    const actor = request.user;
    if (!actor) {
      throw new ForbiddenException('Authentication required');
    }

    this.policyService.assertPermission(
      actor,
      requirement.permission,
      requirement.minScope ?? 'self',
    );

    const isCeo =
      actor.primaryRoleCode === SYSTEM_ROLE_CODES.CEO ||
      actor.roleCodes.includes(SYSTEM_ROLE_CODES.CEO);

    if (requirement.sensitiveAuditAction || (isCeo && request.method === 'GET')) {
      const action =
        requirement.sensitiveAuditAction ??
        `CEO_SENSITIVE_VIEW:${requirement.permission.toUpperCase()}`;
      await this.auditService.log({
        actorId: actor.id,
        action,
        resourceType: requirement.permission.split('.')[0],
        resourceId: Array.isArray(request.params?.id)
          ? request.params.id[0]
          : (request.params?.id ?? null),
        departmentId: actor.departmentId,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        metadata: {
          path: request.originalUrl,
          method: request.method,
        },
      });
    }

    return true;
  }
}
