import { friendlyResponseError, friendlyThrownError } from './errors';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
const API_WAKE_TIMEOUT_MS = 90_000;
const API_WAKE_RETRY_DELAY_MS = 5_000;

export async function waitForApiAvailability(): Promise<void> {
  const deadline = Date.now() + API_WAKE_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);

    try {
      const response = await fetch(`${API_BASE}/health`, {
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      });

      if (response.ok) {
        const health = (await response.json().catch(() => null)) as { status?: string } | null;
        if (!health || health.status === 'ok') return;
      } else if (response.status !== 429 && response.status < 500) {
        return;
      }
    } catch {
      // A sleeping host can reject or hold the request while its service starts.
    } finally {
      window.clearTimeout(timeout);
    }

    await new Promise((resolve) => window.setTimeout(resolve, API_WAKE_RETRY_DELAY_MS));
  }

  throw new Error('The application server is still starting. Wait about a minute, then try again.');
}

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
