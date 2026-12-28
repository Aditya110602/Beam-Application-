'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@orgflow/shared';
import {
  Award,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Square,
  Trophy,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, EmptyState, ErrorState, MetricTooltip, Skeleton } from '@/components/ui/primitives';
import type {
  ActiveTimerSummary,
  AdminUserSummary,
  LeaderboardRowSummary,
  PerformanceSnapshotSummary,
  TaskSummary,
  TimeLogSummary,
} from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

export default function TasksModulePage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => apiFetch<TaskSummary[]>('/tasks'),
    enabled: Boolean(user),
    refetchInterval: 30_000,
  });

  const activeTimerQuery = useQuery({
    queryKey: ['active-timer'],
    queryFn: () => apiFetch<ActiveTimerSummary | null>('/time-logs/active'),
    enabled: Boolean(user),
    refetchInterval: 30_000,
  });

  const timeLogsQuery = useQuery({
    queryKey: ['time-logs'],
    queryFn: () => apiFetch<TimeLogSummary[]>('/time-logs'),
    enabled: Boolean(user),
  });

  const snapshotsQuery = useQuery({
    queryKey: ['performance-snapshots'],
    queryFn: () => apiFetch<PerformanceSnapshotSummary[]>('/performance/snapshots'),
    enabled: Boolean(user),
  });

  const leaderboardQuery = useQuery({
    queryKey: ['performance-leaderboard'],
    queryFn: () => apiFetch<LeaderboardRowSummary[]>('/performance/leaderboard'),
    enabled: Boolean(user),
  });

  const usersQuery = useQuery({
    queryKey: ['scoped-users'],
    queryFn: () => apiFetch<AdminUserSummary[]>('/org/users'),
    enabled: Boolean(user && user.grants[PERMISSIONS.TASK_ASSIGN]),
  });

  const timerStartedAt = activeTimerQuery.data?.startedAt;
  useEffect(() => {
    if (!timerStartedAt) return;

    const id = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - new Date(timerStartedAt).getTime()) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerStartedAt]);

  const [newTask, setNewTask] = useState({
    title: '',
    description: '',
    assigneeId: '',
    priority: 'MEDIUM',
    difficulty: '3',
    estimatedMinutes: '90',
  });

  const createTaskMut = useMutation({
    mutationFn: () =>
      apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          ...newTask,
          assigneeId: newTask.assigneeId || undefined,
          difficulty: Number(newTask.difficulty),
          estimatedMinutes: Number(newTask.estimatedMinutes),
        }),
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Task created.' });
      setNewTask({ title: '', description: '', assigneeId: '', priority: 'MEDIUM', difficulty: '3', estimatedMinutes: '90' });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (e: Error) => setMsg({ type: 'err', text: e.message }),
  });

  const updateStatusMut = useMutation({
    mutationFn: ({ id, version, status }: { id: string; version: number; status: string }) =>
      apiFetch(`/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ version, status }),
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Task status updated.' });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (e: Error) => setMsg({ type: 'err', text: e.message }),
  });

  const startTimerMut = useMutation({
    mutationFn: (taskId: string) =>
      apiFetch('/time-logs/start', { method: 'POST', body: JSON.stringify({ taskId }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-timer'] });
      queryClient.invalidateQueries({ queryKey: ['time-logs'] });
    },
    onError: (e: Error) => setMsg({ type: 'err', text: e.message }),
  });

  const stopTimerMut = useMutation({
    mutationFn: () => apiFetch('/time-logs/stop', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['active-timer'] });
      queryClient.invalidateQueries({ queryKey: ['time-logs'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (e: Error) => setMsg({ type: 'err', text: e.message }),
  });

  const [disputeReason, setDisputeReason] = useState('');
  const disputeMut = useMutation({
    mutationFn: ({ snapshotId, reason }: { snapshotId: string; reason: string }) =>
      apiFetch('/performance/disputes', {
        method: 'POST',
        body: JSON.stringify({ snapshotId, reason }),
      }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Score dispute submitted and audited.' });
      setDisputeReason('');
      queryClient.invalidateQueries({ queryKey: ['performance-snapshots'] });
    },
    onError: (e: Error) => setMsg({ type: 'err', text: e.message }),
  });

  const recomputeMut = useMutation({
    mutationFn: () => apiFetch('/performance/snapshots/recompute', { method: 'POST' }),
    onSuccess: () => {
      setMsg({ type: 'ok', text: 'Performance snapshots recomputed.' });
      queryClient.invalidateQueries({ queryKey: ['performance-snapshots'] });
      queryClient.invalidateQueries({ queryKey: ['performance-leaderboard'] });
    },
    onError: (e: Error) => setMsg({ type: 'err', text: e.message }),
  });

  const formatTimer = (sec: number) => {
    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  const mySnapshot = (snapshotsQuery.data ?? []).find((s) => s.user?.id === user?.id) ?? snapshotsQuery.data?.[0];

  return (
    <AppShell title="Tasks, Time & Performance">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Active UTC Timer Banner */}
        <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-700/20">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Active UTC Timer (One per user)</div>
              <div className="text-sm font-semibold">
                {activeTimerQuery.data
                  ? `${activeTimerQuery.data.task.title} · ${formatTimer(elapsedSec)}`
                  : 'No active timer running'}
              </div>
            </div>
          </div>
          {activeTimerQuery.data && (
            <button
              type="button"
              onClick={() => stopTimerMut.mutate()}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
            >
              <Square className="h-3.5 w-3.5" /> Stop Timer
            </button>
          )}
        </Card>

        {msg && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              msg.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {msg.text}
          </div>
        )}

        {/* Performance Snapshot + Opt-in Leaderboard */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-brand-600" />
                <MetricTooltip
                  label="Fair Performance Score (0–100)"
                  tip="Weighted: 35% On-Time, 25% Quality, 25% Difficulty-Weighted Efficiency, 15% Manager Rating. Requires >= 5 completed tasks."
                />
              </div>
              {user?.grants[PERMISSIONS.REPORT_VIEW] && (
                <button
                  type="button"
                  onClick={() => recomputeMut.mutate()}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] hover:bg-slate-50 dark:border-slate-700"
                >
                  Run Snapshot Job
                </button>
              )}
            </div>

            {mySnapshot ? (
              mySnapshot.hasEnoughData ? (
                <div className="space-y-3">
                  <div className="flex items-baseline gap-3">
                    <span className="text-3xl font-bold text-brand-600">
                      {Number(mySnapshot.totalScore).toFixed(1)}
                    </span>
                    <span className="text-xs text-slate-500">
                      / 100 ({mySnapshot.completedTaskCount} completed tasks)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                      <div className="text-slate-500">On-Time (35%)</div>
                      <div className="font-semibold">{mySnapshot.onTimeScore}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                      <div className="text-slate-500">Quality (25%)</div>
                      <div className="font-semibold">{mySnapshot.qualityScore}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                      <div className="text-slate-500">Efficiency (25%)</div>
                      <div className="font-semibold">{mySnapshot.efficiencyScore}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                      <div className="text-slate-500">Manager (15%)</div>
                      <div className="font-semibold">{mySnapshot.managerRatingScore}</div>
                    </div>
                  </div>
                  {mySnapshot.managerContext && (
                    <div className="rounded-xl bg-indigo-50 p-2.5 text-xs text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                      Manager coaching note: {mySnapshot.managerContext}
                    </div>
                  )}
                  {user?.grants[PERMISSIONS.PERFORMANCE_DISPUTE] && mySnapshot.user?.id === user.id && (
                    <div className="flex gap-2">
                      <input
                        placeholder="Submit dispute context (e.g. blocked by supplier)..."
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          disputeMut.mutate({ snapshotId: mySnapshot.id, reason: disputeReason })
                        }
                        className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700"
                      >
                        Dispute
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <strong>Not enough data</strong> — Minimum 5 completed tasks required in the
                  period ({mySnapshot.completedTaskCount}/5 completed).
                </div>
              )
            ) : (
              <div className="text-xs text-slate-500">
                Not enough data yet. Snapshots are generated nightly.
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-brand-600" />
              <h2 className="text-sm font-semibold">Opt-In Team Leaderboard</h2>
            </div>
            {(leaderboardQuery.data ?? []).length === 0 ? (
              <p className="text-xs text-slate-500">No opted-in team scores available yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {(leaderboardQuery.data ?? []).map((row, idx) => (
                  <div key={row.id} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800">
                    <span>
                      #{idx + 1} {row.user.fullName}
                    </span>
                    <Badge variant="brand">{Number(row.totalScore).toFixed(1)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Create Task */}
        {user?.grants[PERMISSIONS.TASK_CREATE] && (
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Plus className="h-4 w-4 text-brand-600" /> Create &amp; Assign Task
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              <input
                placeholder="Task title"
                value={newTask.title}
                onChange={(e) => setNewTask((s) => ({ ...s, title: e.target.value }))}
                className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                value={newTask.assigneeId}
                onChange={(e) => setNewTask((s) => ({ ...s, assigneeId: e.target.value }))}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="">Unassigned</option>
                {(usersQuery.data ?? []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </select>
              <select
                value={newTask.difficulty}
                onChange={(e) => setNewTask((s) => ({ ...s, difficulty: e.target.value }))}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>
                    Difficulty {d}/5
                  </option>
                ))}
              </select>
              <input
                type="number"
                placeholder="Est. mins"
                value={newTask.estimatedMinutes}
                onChange={(e) => setNewTask((s) => ({ ...s, estimatedMinutes: e.target.value }))}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              type="button"
              onClick={() => createTaskMut.mutate()}
              disabled={createTaskMut.isPending}
              className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-700"
            >
              Create Task
            </button>
          </Card>
        )}

        {/* Task List with Variance & Optimistic Locking */}
        <Card className="p-5">
          <h2 className="text-sm font-semibold mb-4">Scoped Tasks &amp; Time Variance</h2>
          {tasksQuery.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : tasksQuery.error ? (
            <ErrorState message={(tasksQuery.error as Error).message} onRetry={() => tasksQuery.refetch()} />
          ) : (tasksQuery.data ?? []).length === 0 ? (
            <EmptyState title="No tasks in scope" description="Tasks assigned to you or your team appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-4">Task</th>
                    <th className="py-2 pr-4">Assignee</th>
                    <th className="py-2 pr-4">Diff</th>
                    <th className="py-2 pr-4">Est / Logged / Var</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(tasksQuery.data ?? []).map((t) => (
                    <tr key={t.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium">{t.title}</div>
                        <div className="text-[11px] text-slate-500">v{t.version} · {t.priority}</div>
                      </td>
                      <td className="py-2.5 pr-4">{t.assignee?.fullName ?? '—'}</td>
                      <td className="py-2.5 pr-4">{t.difficulty}/5</td>
                      <td className="py-2.5 pr-4">
                        {t.estimatedMinutes}m / {t.loggedMinutes}m (
                        <span className={t.varianceMinutes > 0 ? 'text-red-600' : 'text-emerald-600'}>
                          {t.varianceMinutes > 0 ? `+${t.varianceMinutes}m` : `${t.varianceMinutes}m`}
                        </span>
                        )
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={t.status === 'DONE' ? 'success' : t.status === 'REJECTED' ? 'danger' : 'brand'}>
                          {t.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                        {!activeTimerQuery.data && t.status !== 'DONE' && (
                          <button
                            type="button"
                            onClick={() => startTimerMut.mutate(t.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700"
                          >
                            <Play className="h-3 w-3" /> Start
                          </button>
                        )}
                        {t.status === 'ASSIGNED' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateStatusMut.mutate({ id: t.id, version: t.version, status: 'IN_PROGRESS' })
                            }
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700"
                          >
                            Begin
                          </button>
                        )}
                        {t.status === 'IN_PROGRESS' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateStatusMut.mutate({ id: t.id, version: t.version, status: 'REVIEW' })
                            }
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-700"
                          >
                            Review
                          </button>
                        )}
                        {t.status === 'REVIEW' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateStatusMut.mutate({ id: t.id, version: t.version, status: 'DONE' })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] text-white"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Done
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Recent Time Logs */}
        <Card className="p-5">
          <h2 className="text-sm font-semibold mb-3">Recent Time Logs (UTC)</h2>
          <div className="space-y-1.5 text-xs">
            {(timeLogsQuery.data ?? []).slice(0, 8).map((l) => (
              <div key={l.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                <span>
                  {l.user.fullName} — <strong>{l.task.title}</strong>
                </span>
                <span className="text-slate-500">
                  {Math.round(l.durationSeconds / 60)}m · {l.approvalStatus}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
