'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@orgflow/shared';
import { ArrowLeft, Check, Clock3, Play, Plus, Send, Square, Timer, X } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';

type TaskStatus = 'CREATED' | 'ASSIGNED' | 'IN_PROGRESS' | 'REVIEW' | 'DONE' | 'REJECTED';
interface TaskRecord {
  id: string;
  title: string;
  description: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  estimatedMinutes: number;
  deadline: string | null;
  status: TaskStatus;
  assigneeId: string | null;
  assignee: { id: string; fullName: string } | null;
  assigner: { id: string; fullName: string };
  project: { id: string; name: string } | null;
  timeLogs: Array<{ id: string; startedAt: string; endedAt: string | null; durationSeconds: number }>;
}
interface ActiveTimer {
  id: string;
  taskId: string;
  startedAt: string;
  task: { id: string; title: string; status: TaskStatus };
}
const EMPTY_TASKS: TaskRecord[] = [];

const STATUS_LABEL: Record<TaskStatus, string> = {
  CREATED: 'Created',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  REVIEW: 'In review',
  DONE: 'Completed',
  REJECTED: 'Needs rework',
};
const STATUS_STYLE: Record<TaskStatus, 'neutral' | 'brand' | 'success' | 'warning' | 'danger'> = {
  CREATED: 'neutral',
  ASSIGNED: 'brand',
  IN_PROGRESS: 'brand',
  REVIEW: 'warning',
  DONE: 'success',
  REJECTED: 'danger',
};

function formatDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600).toString().padStart(2, '0');
  const minutes = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
  const rest = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${hours}:${minutes}:${rest}`;
}

export function TasksWorkspace() {
  const { user, apiFetch } = useAuth();
  const client = useQueryClient();
  const grants = user?.grants ?? {};
  const canCreate = Boolean(grants[PERMISSIONS.TASK_CREATE]);
  const canAssign = Boolean(grants[PERMISSIONS.TASK_ASSIGN]);
  const canTrackTime = Boolean(grants[PERMISSIONS.TIME_LOG]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskRecord['priority']>('MEDIUM');
  const [estimate, setEstimate] = useState(60);
  const [deadline, setDeadline] = useState('');
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const tasksQuery = useQuery({
    queryKey: ['tasks-workspace'],
    queryFn: () => apiFetch<TaskRecord[]>('/tasks'),
    enabled: Boolean(user),
  });
  const activeQuery = useQuery({
    queryKey: ['tasks-active-timer'],
    queryFn: () => apiFetch<ActiveTimer | null>('/tasks/time/active'),
    enabled: Boolean(user && canTrackTime),
    refetchInterval: 30_000,
  });

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['tasks-workspace'] });
    void client.invalidateQueries({ queryKey: ['tasks-active-timer'] });
  };
  const createTask = useMutation({
    mutationFn: () =>
      apiFetch<TaskRecord>('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description: description || undefined,
          priority,
          estimatedMinutes: Number(estimate),
          deadline: deadline || undefined,
          ...(canAssign ? {} : { assigneeId: user?.id }),
        }),
      }),
    onSuccess: () => {
      setTitle('');
      setDescription('');
      setDeadline('');
      setPriority('MEDIUM');
      setEstimate(60);
      setShowCreate(false);
      refresh();
    },
  });
  const startTimer = useMutation({
    mutationFn: (taskId: string) =>
      apiFetch<ActiveTimer>(`/tasks/${taskId}/time/start`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const stopTimer = useMutation({
    mutationFn: (logId: string) =>
      apiFetch(`/tasks/time/${logId}/stop`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      apiFetch(`/tasks/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: refresh,
  });

  const tasks = tasksQuery.data ?? EMPTY_TASKS;
  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) => {
        const matchesStatus = statusFilter === 'ALL' || task.status === statusFilter;
        const value = `${task.title} ${task.description ?? ''} ${task.assignee?.fullName ?? ''}`.toLowerCase();
        return matchesStatus && value.includes(search.toLowerCase());
      }),
    [tasks, statusFilter, search],
  );
  const completed = tasks.filter((task) => task.status === 'DONE').length;
  const open = tasks.filter((task) => !['DONE', 'REJECTED'].includes(task.status)).length;
  const trackedSeconds = tasks.reduce(
    (sum, task) => sum + task.timeLogs.reduce((total, entry) => total + entry.durationSeconds, 0),
    0,
  );
  const active = activeQuery.data ?? null;

  const submitTask = (event: FormEvent) => {
    event.preventDefault();
    createTask.mutate();
  };

  return (
    <AppShell title="Tasks & Time">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/launcher" className="mb-2 inline-flex items-center gap-1 text-xs text-brand-600 hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> App Launcher
            </Link>
            <h2 className="text-2xl font-semibold tracking-tight">Tasks &amp; Time</h2>
            <p className="mt-1 text-sm text-slate-500">Manage assigned work, review progress, and track focus time.</p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate((value) => !value)}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" /> New task
            </button>
          )}
        </div>

        {active && (
          <Card className="flex flex-wrap items-center justify-between gap-4 border-brand-200 bg-brand-50/70 p-4 dark:border-brand-700/50 dark:bg-brand-900/20">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm dark:bg-slate-900">
                <Timer className="h-5 w-5" />
              </span>
              <div>
                <div className="text-xs font-medium text-brand-700 dark:text-indigo-300">Timer running</div>
                <div className="font-semibold">{active.task.title}</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-lg tabular-nums">
                {formatDuration(now === null ? 0 : Math.floor((now - new Date(active.startedAt).getTime()) / 1000))}
              </span>
              <button
                type="button"
                onClick={() => stopTimer.mutate(active.id)}
                disabled={stopTimer.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50 dark:bg-white dark:text-slate-900"
              >
                <Square className="h-3.5 w-3.5" /> Stop timer
              </button>
            </div>
          </Card>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Metric icon={<Clock3 className="h-4 w-4" />} label="Open tasks" value={String(open)} />
          <Metric icon={<Check className="h-4 w-4" />} label="Completed tasks" value={String(completed)} />
          <Metric icon={<Timer className="h-4 w-4" />} label="Time logged" value={`${(trackedSeconds / 3600).toFixed(1)}h`} />
        </div>

        {showCreate && (
          <Card className="p-5">
            <form onSubmit={submitTask} className="grid gap-4 md:grid-cols-2">
              <label className="space-y-1 text-xs font-medium">
                <span>Task title</span>
                <input value={title} onChange={(event) => setTitle(event.target.value)} required minLength={2} maxLength={240} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Priority</span>
                <select value={priority} onChange={(event) => setPriority(event.target.value as TaskRecord['priority'])} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                  {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Estimated minutes</span>
                <input type="number" min={5} max={100000} value={estimate} onChange={(event) => setEstimate(Number(event.target.value))} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Due date</span>
                <input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </label>
              <label className="space-y-1 text-xs font-medium md:col-span-2">
                <span>Description</span>
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              </label>
              {createTask.error && <p className="text-xs text-red-600 md:col-span-2">{(createTask.error as Error).message}</p>}
              <div className="flex gap-2 md:col-span-2">
                <button type="submit" disabled={createTask.isPending} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">{createTask.isPending ? 'Saving…' : 'Create task'}</button>
                <button type="button" onClick={() => setShowCreate(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium">Cancel</button>
              </div>
            </form>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-semibold">Work queue</h3>
              <p className="text-xs text-slate-500">Showing tasks within your role and department scope.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tasks" className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800">
                <option value="ALL">All statuses</option>
                {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          {tasksQuery.isLoading ? (
            <div className="space-y-3 p-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>
          ) : tasksQuery.error ? (
            <div className="p-4"><ErrorState message={(tasksQuery.error as Error).message} onRetry={() => void tasksQuery.refetch()} /></div>
          ) : visibleTasks.length === 0 ? (
            <div className="p-4"><EmptyState title="No tasks match this view" description="Change the filters or create a task to get started." /></div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleTasks.map((task) => {
                const mine = task.assigneeId === user?.id;
                const isActive = active?.taskId === task.id;
                const elapsed = task.timeLogs.reduce((sum, entry) => sum + entry.durationSeconds, 0);
                const actions: Array<{ label: string; status: TaskStatus; icon: React.ReactNode }> = [];
                if (mine && ['ASSIGNED', 'REJECTED', 'CREATED'].includes(task.status)) actions.push({ label: task.status === 'REJECTED' ? 'Resume work' : 'Start work', status: 'IN_PROGRESS', icon: <Play className="h-3.5 w-3.5" /> });
                if (mine && task.status === 'IN_PROGRESS') actions.push({ label: 'Submit for review', status: 'REVIEW', icon: <Send className="h-3.5 w-3.5" /> });
                if (canAssign && task.status === 'REVIEW') {
                  actions.push({ label: 'Complete', status: 'DONE', icon: <Check className="h-3.5 w-3.5" /> });
                  actions.push({ label: 'Needs rework', status: 'REJECTED', icon: <X className="h-3.5 w-3.5" /> });
                }
                return (
                  <article key={task.id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold">{task.title}</h4>
                          <Badge variant={STATUS_STYLE[task.status]}>{STATUS_LABEL[task.status]}</Badge>
                          <Badge variant={task.priority === 'CRITICAL' || task.priority === 'HIGH' ? 'danger' : 'neutral'}>{task.priority}</Badge>
                        </div>
                        {task.description && <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">{task.description}</p>}
                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                          <span>Assigned to {task.assignee?.fullName ?? 'Unassigned'}</span>
                          <span>Estimate {Math.round(task.estimatedMinutes / 60 * 10) / 10}h</span>
                          <span>Logged {formatDuration(elapsed)}</span>
                          {task.deadline && <span>Due {new Date(task.deadline).toLocaleDateString()}</span>}
                          {task.project && <span>{task.project.name}</span>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canTrackTime && mine && !['DONE', 'REJECTED'].includes(task.status) && (
                          <button type="button" onClick={() => isActive ? stopTimer.mutate(active!.id) : startTimer.mutate(task.id)} disabled={startTimer.isPending || stopTimer.isPending || Boolean(active && !isActive)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">
                            {isActive ? <><Square className="h-3.5 w-3.5" /> Stop</> : <><Play className="h-3.5 w-3.5" /> Track time</>}
                          </button>
                        )}
                        {actions.map((action) => (
                          <button key={action.status} type="button" onClick={() => updateStatus.mutate({ id: task.id, status: action.status })} disabled={updateStatus.isPending} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50">
                            {action.icon}{action.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {(startTimer.error || stopTimer.error || updateStatus.error) && (
                      <p className="mt-3 text-xs text-red-600">{((startTimer.error || stopTimer.error || updateStatus.error) as Error).message}</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-700/20 dark:text-indigo-300">{icon}</span>
      <span><span className="block text-xs text-slate-500">{label}</span><span className="text-lg font-semibold">{value}</span></span>
    </Card>
  );
}
