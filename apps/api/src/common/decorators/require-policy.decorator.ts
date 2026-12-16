import { SetMetadata } from '@nestjs/common';
import { AccessScope, PermissionKey } from '@orgflow/shared';

export const POLICY_METADATA_KEY = 'orgflow_policy_requirement';

export interface PolicyRequirement {
  permission: PermissionKey | string;
  minScope?: AccessScope;
  sensitiveAuditAction?: string;
}

export const RequirePolicy = (
  permission: PermissionKey | string,
  options?: { minScope?: AccessScope; sensitiveAuditAction?: string },
) =>
  SetMetadata(POLICY_METADATA_KEY, {
    permission,
    minScope: options?.minScope,
    sensitiveAuditAction: options?.sensitiveAuditAction,
  } satisfies PolicyRequirement);
