'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, LogOut, ShieldCheck, Smartphone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';

interface ActiveSession {
  id: string;
  deviceInfo: string | null;
  ipAddress: string | null;
  lastActiveAt: string;
  createdAt: string;
  expiresAt: string;
}

export default function SecuritySettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, apiFetch, logoutEverywhere } = useAuth();

  const sessionsQuery = useQuery({
    queryKey: ['my-sessions'],
    queryFn: () => apiFetch<ActiveSession[]>('/auth/sessions'),
    enabled: Boolean(user),
  });

  const revokeMutation = useMutation({
    mutationFn: (sessionId: string) =>
      apiFetch(`/auth/sessions/${sessionId}/revoke`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-sessions'] });
    },
  });

  return (
    <AppShell title="Security & 2FA">
      <div className="mx-auto max-w-4xl space-y-6">
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-brand-600" />
              <div>
                <h2 className="text-base font-semibold">Authenticator Two-Factor Authentication</h2>
                <p className="text-xs text-slate-500">
                  Your Authenticator app generates a rotating code for each sign-in.
                </p>
              </div>
            </div>
            <Badge variant={user?.totpEnabled ? 'success' : 'warning'}>
              {user?.totpEnabled ? 'Active' : 'Setup required'}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            Each account has a unique setup key. The key is emailed to {user?.email} during setup;
            only the Authenticator app generates the sign-in codes.
          </p>
        </Card>

        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Smartphone className="h-5 w-5 text-brand-600" />
              <div>
                <h2 className="text-base font-semibold">Active Devices &amp; Sessions</h2>
                <p className="text-xs text-slate-500">
                  All timestamps are displayed in UTC. Revoke unfamiliar devices anytime.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logoutEverywhere();
                router.replace('/login');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              <LogOut className="h-3.5 w-3.5" /> Log Out Everywhere
            </button>
          </div>

          {sessionsQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : sessionsQuery.error ? (
            <ErrorState
              message={(sessionsQuery.error as Error).message}
              onRetry={() => sessionsQuery.refetch()}
            />
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(sessionsQuery.data ?? []).map((sess) => (
                <div key={sess.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <Laptop className="h-4 w-4 text-slate-400 mt-1 shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                        {sess.deviceInfo ?? 'Browser Session'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        IP: {sess.ipAddress ?? 'Unknown'} · Last active:{' '}
                        {new Date(sess.lastActiveAt).toISOString()}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => revokeMutation.mutate(sess.id)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
