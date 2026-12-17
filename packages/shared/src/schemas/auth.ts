import { z } from 'zod';
import { SCOPES } from '../permissions';

export const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(256),
  totpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Authenticator code must be 6 digits')
    .optional()
    .or(z.literal('')),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const passwordPolicySchema = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[0-9]/, 'Password must include a number')
  .regex(/[^A-Za-z0-9]/, 'Password must include a special character');

export const activateAccountSchema = z.object({
  token: z.string().trim().min(16).max(256),
  password: passwordPolicySchema,
});

export type ActivateAccountInput = z.infer<typeof activateAccountSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(255),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(256),
  password: passwordPolicySchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const createUserSchema = z.object({
  email: z.string().trim().email().max(255),
  fullName: z.string().trim().min(2).max(160),
  departmentId: z.string().uuid(),
  designationId: z.string().uuid(),
  primaryRoleId: z.string().uuid(),
  managerId: z.string().uuid().optional(),
  employeeCode: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9-]+$/i)
    .optional(),
  phone: z.string().trim().max(32).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'mr']).default('en'),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const bulkImportUsersSchema = z.object({
  rows: z
    .array(
      z.object({
        fullName: z.string().trim().min(2).max(160),
        email: z.string().trim().email().max(255),
        departmentCode: z.string().trim().min(2).max(32),
        designationCode: z.string().trim().min(2).max(32),
        roleCode: z.string().trim().min(2).max(48),
        phone: z.string().trim().max(32).optional(),
        employeeCode: z.string().trim().max(32).optional(),
      }),
    )
    .min(1)
    .max(200),
});

export type BulkImportUsersInput = z.infer<typeof bulkImportUsersSchema>;

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(160).optional(),
  departmentId: z.string().uuid().optional(),
  designationId: z.string().uuid().optional(),
  transferReason: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(32).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'mr']).optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const smtpSettingsSchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean().default(false),
  username: z.string().trim().max(255).optional().nullable(),
  password: z.string().max(512).optional().nullable(),
  fromAddress: z.string().trim().min(3).max(255),
});

export type SmtpSettingsInput = z.infer<typeof smtpSettingsSchema>;

export const sendTestEmailSchema = z.object({
  recipient: z.string().trim().email().max(255),
});

export type SendTestEmailInput = z.infer<typeof sendTestEmailSchema>;

export const updateRolePermissionsSchema = z.object({
  grants: z
    .array(
      z.object({
        permissionId: z.string().uuid(),
        scope: z.enum(SCOPES),
      }),
    )
    .min(1),
});

export type UpdateRolePermissionsInput = z.infer<typeof updateRolePermissionsSchema>;

export const createDepartmentSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_]+$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  parentDepartmentId: z.string().uuid().nullable().optional(),
});

export const createDesignationSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_]+$/),
  title: z.string().trim().min(2).max(120),
  departmentId: z.string().uuid(),
  level: z.number().int().min(1).max(20).default(1),
});

export const createReportingLineSchema = z.object({
  subordinateId: z.string().uuid(),
  managerId: z.string().uuid(),
  validFrom: z.string().datetime().optional(),
  validTo: z.string().datetime().nullable().optional(),
  isPrimary: z.boolean().default(true),
});
