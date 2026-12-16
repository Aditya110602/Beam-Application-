import { AccessScope, PermissionKey } from '@orgflow/shared';

export interface EffectiveGrant {
  permission: PermissionKey | string;
  scope: AccessScope;
}

export interface AuthActor {
  id: string;
  email: string;
  fullName: string;
  departmentId: string;
  departmentCode: string;
  designationId: string;
  primaryRoleId: string;
  primaryRoleCode: string;
  roleCodes: string[];
  grants: Record<string, AccessScope>;
  sessionId: string;
  tokenVersion: number;
  totpEnabled: boolean;
}
