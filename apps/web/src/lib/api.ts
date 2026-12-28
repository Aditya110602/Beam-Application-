import { friendlyResponseError, friendlyThrownError } from './errors';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface LoginResponse {
  requiresTotp?: boolean;
  requiresTotpSetup?: boolean;
  accessToken?: string;
  mustEnroll2fa?: boolean;
  user?: {
    id: string;
    email: string;
    fullName: string;
    departmentId: string;
    departmentCode: string;
    primaryRoleCode: string;
    totpEnabled: boolean;
    grants: Record<string, string>;
  };
}

export class LoginRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super('Too many sign-in attempts. Please wait before trying again.');
    this.name = 'LoginRateLimitError';
  }
}

export async function apiLogin(payload: {
  email: string;
  password: string;
  totpCode?: string;
}): Promise<LoginResponse> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new Error(friendlyThrownError(error, 'Unable to sign in. Please try again.'));
  }

  if (!res.ok) {
    if (res.status === 429) {
      const retryAfterHeader = Number(res.headers.get('retry-after'));
      const retryAfterSeconds =
        Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
          ? Math.ceil(retryAfterHeader)
          : 60;
      throw new LoginRateLimitError(retryAfterSeconds);
    }
    throw new Error(await friendlyResponseError(res, 'Unable to sign in. Please try again.'));
  }

  return res.json();
}
