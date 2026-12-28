'use client';

import { DndContext, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, TASK_STATUSES } from '@orgflow/shared';
import { Cpu, Star } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import type { RndTaskSummary, RndWorkspace } from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

function DraggableTaskCard({ task, onSelectForEval }: { task: RndTaskSummary; onSelectForEval: (task: RndTaskSummary) => void }) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: task.id, data: task });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className="cursor-grab rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800 space-y-1.5"
    >
      <div className="text-xs font-semibold">{task.title}</div>
      <div className="text-[11px] text-slate-500">
        {task.assignee?.fullName ?? 'Unassigned'} · {task.loggedMinutes}/{task.estimatedMinutes}m
      </div>
      <div className="flex items-center justify-between pt-1">
        <Badge>{task.priority}</Badge>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onSelectForEval(task)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:underline"
        >
          <Star className="h-3 w-3" /> Evaluate
        </button>
      </div>
    </div>
  );
}

function KanbanColumn({
  status,
  tasks,
  onSelectForEval,
}: {
  status: string;
  tasks: RndTaskSummary[];
  onSelectForEval: (task: RndTaskSummary) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      className={`rounded-2xl border p-3 min-h-[260px] space-y-2.5 ${
        isOver
          ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-700/10'
          : 'border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-900/50'
      }`}
    >
      <div className="flex items-center justify-between text-xs font-semibold">
        <span>{status}</span>
        <Badge>{tasks.length}</Badge>
      </div>
      {tasks.map((t) => (
        <DraggableTaskCard key={t.id} task={t} onSelectForEval={onSelectForEval} />
      ))}
    </div>
  );
}

export default function RndModulePage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [view, setView] = useState<'kanban' | 'list' | 'gantt'>('kanban');
  const [evalTask, setEvalTask] = useState<RndTaskSummary | null>(null);
  const [evalForm, setEvalForm] = useState({ qualityScore: 8, timelinessScore: 8, innovationScore: 8, comments: '' });
  const [msg, setMsg] = useState<string | null>(null);

  const wsQuery = useQuery({
    queryKey: ['rnd-workspace'],
    queryFn: () => apiFetch<RndWorkspace>('/rnd/workspace'),
    enabled: Boolean(user),
  });

  const moveMut = useMutation({
    mutationFn: ({ id, version, status }: { id: string; version: number; status: string }) =>
      apiFetch(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ version, status }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rnd-workspace'] }),
    onError: (e: Error) => setMsg(e.message),
  });

  const evalMut = useMutation({
    mutationFn: () => {
      if (!evalTask) throw new Error('Select a task to evaluate.');
      return apiFetch('/rnd/evaluations', {
        method: 'POST',
        body: JSON.stringify({
          taskId: evalTask.id,
          qualityScore: Number(evalForm.qualityScore),
          timelinessScore: Number(evalForm.timelinessScore),
          innovationScore: Number(evalForm.innovationScore),
          comments: evalForm.comments,
        }),
      });
    },
    onSuccess: () => {
      setMsg('Evaluation recorded and audited.');
      setEvalTask(null);
      queryClient.invalidateQueries({ queryKey: ['rnd-workspace'] });
    },
    onError: (e: Error) => setMsg(e.message),
  });

  const project = wsQuery.data?.projects?.[0];
  const tasks = project?.tasks ?? [];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const task = tasks.find((item) => item.id === active.id);
    const nextStatus = String(over.id);
    if (task && task.status !== nextStatus) {
      moveMut.mutate({ id: task.id, version: task.version, status: nextStatus });
    }
  };

  return (
    <AppShell title="R&D Studio & CTO Evaluation">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-brand-600" />
            <div>
              <h2 className="text-base font-semibold">{project?.name ?? 'R&D Projects'}</h2>
              <p className="text-xs text-slate-500">
                {project?.sprints?.[0]?.name ?? 'Active Sprint'} · Drag tasks across Kanban columns
              </p>
            </div>
          </div>

          <div className="flex gap-1.5">
            {(['kanban', 'list', 'gantt'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium capitalize ${
                  view === v
                    ? 'bg-brand-600 text-white'
                    : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {msg && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs text-indigo-800">
            {msg}
          </div>
        )}

        {wsQuery.isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : wsQuery.error ? (
          <ErrorState message={(wsQuery.error as Error).message} onRetry={() => wsQuery.refetch()} />
        ) : (
          <>
            {view === 'kanban' && (
              <DndContext onDragEnd={handleDragEnd}>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6">
                  {TASK_STATUSES.map((st) => (
                    <KanbanColumn
                      key={st}
                      status={st}
                      tasks={tasks.filter((task) => task.status === st)}
                      onSelectForEval={setEvalTask}
                    />
                  ))}
                </div>
              </DndContext>
            )}

            {view === 'list' && (
              <Card className="p-5 space-y-2 text-xs">
                {tasks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between border-b border-slate-100 py-2 dark:border-slate-800">
                    <div>
                      <span className="font-semibold">{t.title}</span> · {t.assignee?.fullName ?? 'Unassigned'}
                    </div>
                    <div className="flex items-center gap-2">
                      <span>Est {t.estimatedMinutes}m / Log {t.loggedMinutes}m</span>
                      <Badge>{t.status}</Badge>
                    </div>
                  </div>
                ))}
              </Card>
            )}

            {view === 'gantt' && (
              <Card className="p-5 space-y-3">
                <h3 className="text-sm font-semibold">Sprint Timeline &amp; Estimate Utilization</h3>
                {tasks.map((t) => {
                  const pct = Math.min(100, Math.round((t.loggedMinutes / Math.max(1, t.estimatedMinutes)) * 100));
                  return (
                    <div key={t.id} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>{t.title}</span>
                        <span className="text-slate-500">
                          {t.loggedMinutes}m / {t.estimatedMinutes}m ({pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pct > 100 ? 'bg-red-500' : 'bg-brand-600'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </Card>
            )}

            {/* Engineer Workload View */}
            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-semibold">Engineer Workload View</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                {(wsQuery.data?.workload ?? []).map((w) => (
                  <div key={w.userId} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="font-semibold">{w.fullName}</div>
                    <div className="text-slate-500 mt-1">
                      {w.taskCount} tasks · Est {w.estimatedMinutes}m · Logged {w.loggedMinutes}m
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}

        {/* CTO / Lead Evaluation Modal */}
        {evalTask && user?.grants[PERMISSIONS.TASK_EVALUATE] && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
            <Card className="w-full max-w-md p-6 space-y-4">
              <h3 className="text-sm font-semibold">Evaluate: {evalTask.title}</h3>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <label>
                  Quality (1-10)
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={evalForm.qualityScore}
                    onChange={(e) => setEvalForm((s) => ({ ...s, qualityScore: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label>
                  Timeliness (1-10)
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={evalForm.timelinessScore}
                    onChange={(e) => setEvalForm((s) => ({ ...s, timelinessScore: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label>
                  Innovation (1-10)
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={evalForm.innovationScore}
                    onChange={(e) => setEvalForm((s) => ({ ...s, innovationScore: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>
              <textarea
                placeholder="Evaluation feedback..."
                value={evalForm.comments}
                onChange={(e) => setEvalForm((s) => ({ ...s, comments: e.target.value }))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEvalTask(null)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => evalMut.mutate()}
                  className="rounded-xl bg-brand-600 px-4 py-1.5 text-xs font-medium text-white"
                >
                  Submit Evaluation
                </button>
              </div>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
