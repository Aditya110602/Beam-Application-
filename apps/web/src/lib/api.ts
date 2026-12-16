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

export async function apiLogin(payload: {
  email: string;
  password: string;
  totpCode?: string;
}): Promise<LoginResponse> {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message ?? 'Login failed');
  }

  return res.json();
}
