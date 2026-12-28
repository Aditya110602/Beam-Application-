'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@orgflow/shared';
import { CalendarCheck, Check, GitBranch, Users, X } from 'lucide-react';
import { useState } from 'react';
import { OrganizationChart } from '@/components/hr/OrganizationChart';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import type { HrOverview } from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

export default function HrModulePage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [leave, setLeave] = useState({
    leaveType: 'CASUAL',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: '',
  });
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const hrQuery = useQuery({
    queryKey: ['hr-overview'],
    queryFn: () => apiFetch<HrOverview>('/hr/overview'),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const checkInMut = useMutation({
    mutationFn: () => apiFetch('/hr/attendance/check-in', { method: 'POST' }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Checked in successfully.' });
      queryClient.invalidateQueries({ queryKey: ['hr-overview'] });
    },
    onError: (error: Error) => setNotice({ tone: 'error', text: error.message }),
  });

  const checkOutMut = useMutation({
    mutationFn: () => apiFetch('/hr/attendance/check-out', { method: 'POST' }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Checked out successfully.' });
      queryClient.invalidateQueries({ queryKey: ['hr-overview'] });
    },
    onError: (error: Error) => setNotice({ tone: 'error', text: error.message }),
  });

  const leaveMut = useMutation({
    mutationFn: () =>
      apiFetch('/hr/leaves', {
        method: 'POST',
        body: JSON.stringify({
          leaveType: leave.leaveType,
          startDate: `${leave.startDate}T00:00:00.000Z`,
          endDate: `${leave.endDate}T23:59:59.000Z`,
          reason: leave.reason.trim(),
        }),
      }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Leave request submitted.' });
      setLeave((s) => ({ ...s, reason: '' }));
      queryClient.invalidateQueries({ queryKey: ['hr-overview'] });
    },
    onError: (error: Error) => setNotice({ tone: 'error', text: error.message }),
  });

  const reviewLeaveMut = useMutation({
    mutationFn: ({ id, approved }: { id: string; approved: boolean }) =>
      apiFetch(`/hr/leaves/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ approved }),
      }),
    onSuccess: (_result, variables) => {
      setNotice({
        tone: 'success',
        text: variables.approved ? 'Leave request approved.' : 'Leave request declined.',
      });
      queryClient.invalidateQueries({ queryKey: ['hr-overview'] });
    },
    onError: (error: Error) => setNotice({ tone: 'error', text: error.message }),
  });

  return (
    <AppShell title="Human Resources & Attendance">
      <div className="mx-auto max-w-6xl space-y-6">
        {notice && (
          <div
            role={notice.tone === 'error' ? 'alert' : 'status'}
            className={`rounded-xl border px-4 py-2 text-xs ${
              notice.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300'
            }`}
          >
            {notice.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <CalendarCheck className="h-4 w-4 text-brand-600" /> Daily Attendance (UTC)
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => checkInMut.mutate()}
                disabled={checkInMut.isPending || checkOutMut.isPending}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
              >
                {checkInMut.isPending ? 'Checking in...' : 'Check in'}
              </button>
              <button
                type="button"
                onClick={() => checkOutMut.mutate()}
                disabled={checkOutMut.isPending || checkInMut.isPending}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                {checkOutMut.isPending ? 'Checking out...' : 'Check out'}
              </button>
            </div>
            <div className="space-y-1.5 text-xs pt-2">
              {(hrQuery.data?.attendance ?? []).slice(0, 6).map((a) => (
                <div key={a.id} className="flex justify-between border-b border-slate-100 py-1 dark:border-slate-800">
                  <span>{a.user?.fullName}</span>
                  <span className="text-slate-500">
                    {new Date(a.workDate).toISOString().slice(0, 10)} · {a.status}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3 p-5">
            <div>
              <h2 className="text-sm font-semibold">Apply for leave</h2>
              <p className="mt-1 text-xs text-slate-500">Choose your dates and add a short reason.</p>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (leave.startDate > leave.endDate) {
                  setNotice({ tone: 'error', text: 'The end date must be on or after the start date.' });
                  return;
                }
                leaveMut.mutate();
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span>Leave type</span>
                  <select
                    value={leave.leaveType}
                    onChange={(e) => setLeave((s) => ({ ...s, leaveType: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="CASUAL">Casual</option>
                    <option value="SICK">Sick</option>
                    <option value="EARNED">Earned</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span>Start date</span>
                  <input
                    type="date"
                    value={leave.startDate}
                    required
                    onChange={(e) => setLeave((s) => ({
                      ...s,
                      startDate: e.target.value,
                      endDate: s.endDate < e.target.value ? e.target.value : s.endDate,
                    }))}
                    className="w-full rounded-xl border border-slate-300 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span>End date</span>
                  <input
                    type="date"
                    value={leave.endDate}
                    min={leave.startDate}
                    required
                    onChange={(e) => setLeave((s) => ({ ...s, endDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>
              <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>Reason</span>
                <textarea
                  required
                  rows={2}
                  placeholder="Add a short reason for leave"
                  value={leave.reason}
                  onChange={(e) => setLeave((s) => ({ ...s, reason: e.target.value }))}
                  className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
              <button
                type="submit"
                disabled={leaveMut.isPending || !leave.reason.trim()}
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-brand-700 disabled:cursor-wait disabled:opacity-60"
              >
                {leaveMut.isPending ? 'Submitting...' : 'Submit leave request'}
              </button>
            </form>
          </Card>
        </div>

        <OrganizationChart />

        {hrQuery.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : hrQuery.error ? (
          <ErrorState message={(hrQuery.error as Error).message} onRetry={() => hrQuery.refetch()} />
        ) : (
          <>
            <Card className="p-5 space-y-3">
              <h2 className="text-sm font-semibold">Leave Requests</h2>
              <div className="space-y-2 text-xs">
                {(hrQuery.data?.leaveRequests ?? []).map((lr) => (
                  <div
                    key={lr.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-800"
                  >
                    <div>
                      <strong>{lr.user?.fullName}</strong> ({lr.leaveType}) · {lr.reason}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          lr.status === 'APPROVED'
                            ? 'success'
                            : lr.status === 'REJECTED'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {lr.status}
                      </Badge>
                      {lr.status === 'PENDING' && user?.grants[PERMISSIONS.LEAVE_MANAGE] && (
                        <>
                          <button
                            type="button"
                            aria-label={`Approve leave request for ${lr.user?.fullName ?? 'employee'}`}
                            disabled={reviewLeaveMut.isPending}
                            onClick={() => reviewLeaveMut.mutate({ id: lr.id, approved: true })}
                            className="rounded-lg bg-emerald-600 p-1 text-white disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Decline leave request for ${lr.user?.fullName ?? 'employee'}`}
                            disabled={reviewLeaveMut.isPending}
                            onClick={() => reviewLeaveMut.mutate({ id: lr.id, approved: false })}
                            className="rounded-lg bg-red-600 p-1 text-white disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Users className="h-4 w-4 text-brand-600" /> Employee Directory
                </h2>
                <div className="space-y-1.5 text-xs max-h-72 overflow-y-auto">
                  {(hrQuery.data?.directory ?? []).map((emp) => (
                    <div key={emp.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <div>
                        <div className="font-medium">{emp.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {emp.designation?.title} · {emp.department?.name}
                        </div>
                      </div>
                      <Badge>{emp.profile?.employeeCode ?? 'EMP'}</Badge>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-brand-600" /> Linked reporting lines
                </h2>
                <p className="text-xs text-slate-500">Reporting relationships saved on employee accounts.</p>
                <div className="space-y-1.5 text-xs max-h-72 overflow-y-auto">
                  {(hrQuery.data?.reportingLines ?? []).length === 0 && (
                    <p className="py-2 text-slate-500">No account reporting links are set.</p>
                  )}
                  {(hrQuery.data?.reportingLines ?? []).map((rl) => (
                    <div key={rl.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <span className="font-medium">{rl.subordinate.fullName}</span>
                      <span className="text-slate-500">reports to → {rl.manager.fullName}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
