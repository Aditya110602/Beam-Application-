type ApiErrorBody = {
  message?: unknown;
  errors?: unknown;
};

const FIELD_LABELS: Record<string, string> = {
  email: 'Email',
  password: 'Password',
  totpCode: 'Authenticator code',
  fullName: 'Full name',
  departmentId: 'Department',
  designationId: 'Job title',
  primaryRoleId: 'Access role',
  managerId: 'Manager',
  employeeCode: 'Employee code',
  fromAddress: 'From address',
  recipient: 'Recipient',
  host: 'SMTP host',
  port: 'SMTP port',
};

function fieldLabel(path: string) {
  const key = path.split('.').filter(Boolean).at(-1) ?? '';
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase());
}

function collectValidationMessages(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (typeof item === 'string') return [item];
      if (!item || typeof item !== 'object') return [];
      const issue = item as { path?: unknown; message?: unknown };
      if (typeof issue.message !== 'string') return [];
      const path = typeof issue.path === 'string' ? issue.path : '';
      return [path ? `${fieldLabel(path)}: ${issue.message}` : issue.message];
    });
  }

  if (!value || typeof value !== 'object') return [];
  const flattened = value as { fieldErrors?: unknown; formErrors?: unknown };
  const messages: string[] = [];
  if (Array.isArray(flattened.formErrors)) {
    messages.push(...flattened.formErrors.filter((item): item is string => typeof item === 'string'));
  }
  if (flattened.fieldErrors && typeof flattened.fieldErrors === 'object') {
    for (const [field, errors] of Object.entries(flattened.fieldErrors)) {
      if (Array.isArray(errors)) {
        for (const error of errors) {
          if (typeof error === 'string') messages.push(`${fieldLabel(field)}: ${error}`);
        }
      }
    }
  }
  return messages;
}

function statusMessage(status: number, fallback?: string) {
  if (status === 400) return 'Some information needs attention. Check the form and try again.';
  if (status === 401) return 'Your sign-in details were not accepted or your session expired. Please sign in again.';
  if (status === 403) return 'You do not have access to this action. Ask an administrator if you need access.';
  if (status === 404) return 'We could not find that item. Refresh the page and try again.';
  if (status === 409) return 'This conflicts with an existing item. Refresh the page or choose different details.';
  if (status === 429) return 'There have been too many attempts. Wait a moment and try again.';
  if (status >= 500) return 'Something went wrong on the server. Please try again shortly.';
  return fallback ?? 'We could not complete that request. Please try again.';
}

function knownMessage(message: string) {
  if (message === 'Invalid credentials or account unavailable') {
    return 'The email or password is incorrect, or the account is inactive.';
  }
  if (message === 'Validation failed') return 'Some information needs attention. Check the form and try again.';
  if (message === 'Invalid, used, or expired activation link') {
    return 'This invitation link has expired or was already used. Ask your administrator to send a new one.';
  }
  if (message === 'Invalid, used, or expired reset token') {
    return 'This password reset link has expired or was already used. Request a new link.';
  }
  if (message === 'Invalid refresh session' || message === 'Session has been revoked') {
    return 'Your sign-in session has ended. Please sign in again.';
  }
  if (message === 'Account is inactive') {
    return 'This account is inactive. Ask an administrator to restore access.';
  }
  if (message === 'Refresh token reuse detected; all sessions revoked') {
    return 'For your security, all sessions were signed out. Please sign in again.';
  }
  if (message === 'Missing bearer token' || message === 'Authentication required') {
    return 'Please sign in to continue.';
  }
  if (message === 'Origin not allowed by CSRF policy') {
    return 'This request could not be verified. Refresh the page and try again.';
  }
  if (message === 'Unable to send your Authenticator setup email. Please contact the administrator.') {
    return 'We could not send your authenticator setup email. Ask the administrator to check email settings.';
  }
  if (message === 'SMTP_USER and SMTP_PASS must both be configured for password authentication.') {
    return 'Enter the Gmail App Password and sender email in SMTP settings before sending email.';
  }
  if (message === 'SMTP_USER and SMTP_PASS are required for this SMTP server.') {
    return 'Enter the username and password for this email provider in SMTP settings.';
  }
  if (message.startsWith('SMTP OAuth2 requires ')) {
    return 'The email provider needs OAuth details. Complete its SMTP setup or switch to App Password authentication.';
  }
  if (message === 'Development auth bypass is unavailable.') {
    return 'Local development sign-in is turned off. Sign in with your account instead.';
  }
  if (message.startsWith('Department code ') && message.endsWith(' already exists')) {
    return 'A department with this code already exists. Choose a different code.';
  }
  if (message === 'A user with this email already exists') {
    return 'An account with this email already exists. Use another email address.';
  }
  if (message === 'User is already activated or deactivated') {
    return 'This account status has already changed. Refresh the page to see the latest status.';
  }
  if (message === 'This action is not available for the selected workspace') {
    return 'This action is unavailable in the selected workspace.';
  }
  if (
    message === 'Cross-department access is denied' ||
    message === 'Cannot transfer users across departments' ||
    message === 'Cannot create users outside your department scope'
  ) {
    return 'You do not have access to this department.';
  }
  if (/^Missing required permission: /i.test(message)) {
    return 'You do not have permission to do this. Ask an administrator if you need access.';
  }
  if (/unique constraint failed/i.test(message)) {
    return 'That value is already in use. Choose a different value and try again.';
  }
  if (/invalid or expired access token|session expired or revoked|session invalidated or account deactivated/i.test(message)) {
    return 'Your session has expired. Please sign in again.';
  }
  if (message === 'Only the CEO can assign or modify CEO/CTO roles') {
    return 'Only a CEO can assign executive access roles.';
  }
  return message;
}

export function friendlyApiErrorMessage(
  body: ApiErrorBody | null | undefined,
  status: number,
  fallback?: string,
) {
  const validationMessages = collectValidationMessages(body?.errors);
  if (validationMessages.length === 0 && body?.message && typeof body.message === 'object') {
    validationMessages.push(...collectValidationMessages(body.message));
  }
  if (validationMessages.length > 0) {
    return `Please check these details: ${validationMessages.join('; ')}`;
  }

  const rawMessage = body?.message;
  const message = Array.isArray(rawMessage)
    ? rawMessage.filter((item): item is string => typeof item === 'string').join(' ')
    : typeof rawMessage === 'string'
      ? rawMessage
      : '';
  if (message) return knownMessage(message);
  return statusMessage(status, fallback);
}

export async function friendlyResponseError(response: Response, fallback?: string) {
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  return friendlyApiErrorMessage(body, response.status, fallback);
}

export function friendlyThrownError(error: unknown, fallback?: string) {
  const message = error instanceof Error ? error.message : '';
  if (/failed to fetch|networkerror|network request failed|fetch failed/i.test(message)) {
    return 'Cannot reach the application server right now. Check that the app is running, then try again.';
  }
  if (message) return knownMessage(message);
  return fallback ?? 'Something went wrong. Please try again.';
}
