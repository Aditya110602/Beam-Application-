'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@orgflow/shared';
import { Factory, Play, Smartphone, Square } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import type { ActiveTimerSummary, ProductionBoard, TaskSummary } from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

const I18N = {
  en: {
    startWork: 'START WORK',
    stopWork: 'STOP WORK',
    logUnits: 'Log Produced Units',
    units: 'Units Produced',
    scrap: 'Scrap Units',
    submit: 'Submit Output',
  },
  hi: {
    startWork: 'काम शुरू करें',
    stopWork: 'काम रोकें',
    logUnits: 'उत्पादन दर्ज करें',
    units: 'तैयार यूनिट',
    scrap: 'खराब यूनिट',
    submit: 'जमा करें',
  },
  mr: {
    startWork: 'काम सुरू करा',
    stopWork: 'काम थांबवा',
    logUnits: 'उत्पादन नोंदवा',
    units: 'तयार युनिट्स',
    scrap: 'खराब युनिट्स',
    submit: 'जमा करा',
  },
};

export default function ProductionModulePage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [mobileModeOverride, setMobileModeOverride] = useState<boolean | null>(null);
  const mobileMode = mobileModeOverride ?? (user?.primaryRoleCode === 'OPERATOR');
  const [lang, setLang] = useState<'en' | 'hi' | 'mr'>('en');
  const [units, setUnits] = useState('50');
  const [scrap, setScrap] = useState('0');
  const [selectedLineId, setSelectedLineId] = useState('');
  const [selectedShiftId, setSelectedShiftId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const boardQuery = useQuery({
    queryKey: ['production-board'],
    queryFn: () => apiFetch<ProductionBoard>('/production/board'),
    enabled: Boolean(user),
    refetchInterval: mobileMode ? false : 30_000,
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => apiFetch<TaskSummary[]>('/tasks'),
    enabled: Boolean(user && mobileMode),
  });

  const activeTimerQuery = useQuery({
    queryKey: ['active-timer'],
    queryFn: () => apiFetch<ActiveTimerSummary | null>('/time-logs/active'),
    enabled: Boolean(user && mobileMode),
    refetchInterval: mobileMode ? 30_000 : false,
  });

  const startMut = useMutation({
    mutationFn: (taskId: string) =>
      apiFetch('/time-logs/start', { method: 'POST', body: JSON.stringify({ taskId }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['active-timer'] }),
  });

  const stopMut = useMutation({
    mutationFn: () => apiFetch('/time-logs/stop', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['active-timer'] }),
  });

  const outputMut = useMutation({
    mutationFn: () =>
      apiFetch('/production/output', {
        method: 'POST',
        body: JSON.stringify({
          productionLineId: selectedLineId || boardQuery.data?.lines?.[0]?.id,
          shiftId: selectedShiftId || boardQuery.data?.shifts?.[0]?.id,
          unitsProduced: Number(units),
          scrapUnits: Number(scrap),
        }),
      }),
    onSuccess: () => {
      setMsg('Production output recorded.');
      queryClient.invalidateQueries({ queryKey: ['production-board'] });
    },
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/production/lines/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['production-board'] }),
  });

  const t = I18N[lang];

  return (
    <AppShell title="Production & Floor Control">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileModeOverride(false)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium ${
                !mobileMode
                  ? 'bg-brand-600 text-white'
                  : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
              }`}
            >
              <Factory className="h-3.5 w-3.5" /> Manager &amp; Line Board
            </button>
            <button
              type="button"
              onClick={() => setMobileModeOverride(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium ${
                mobileMode
                  ? 'bg-brand-600 text-white'
                  : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" /> Operator Mobile View
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(['en', 'hi', 'mr'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium uppercase ${
                  lang === code ? 'bg-brand-50 text-brand-700' : 'text-slate-500'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
        </div>

        {msg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">
            {msg}
          </div>
        )}

        {boardQuery.isLoading ? (
          <Skeleton className="h-48 w-full" />
        ) : boardQuery.error ? (
          <ErrorState message={(boardQuery.error as Error).message} onRetry={() => boardQuery.refetch()} />
        ) : mobileMode ? (
          /* OPERATOR MOBILE VIEW: Large buttons, one-tap timer, minimal text */
          <div className="mx-auto max-w-md space-y-4">
            <Card className="p-6 space-y-4 text-center">
              {activeTimerQuery.data ? (
                <button
                  type="button"
                  onClick={() => stopMut.mutate()}
                  className="w-full h-24 rounded-2xl bg-red-600 text-white text-xl font-bold flex items-center justify-center gap-3 shadow-md active:scale-95"
                >
                  <Square className="h-7 w-7" /> {t.stopWork}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!tasksQuery.data?.[0]}
                  onClick={() => tasksQuery.data?.[0] && startMut.mutate(tasksQuery.data[0].id)}
                  className="w-full h-24 rounded-2xl bg-emerald-600 text-white text-xl font-bold flex items-center justify-center gap-3 shadow-md active:scale-95 disabled:opacity-50"
                >
                  <Play className="h-7 w-7" /> {t.startWork}
                </button>
              )}
              <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {activeTimerQuery.data?.task?.title ?? tasksQuery.data?.[0]?.title ?? 'No task assigned'}
              </div>
            </Card>

            <Card className="p-6 space-y-3">
              <h2 className="text-base font-bold">{t.logUnits}</h2>
              <label className="block text-xs font-medium">{t.units}</label>
              <input
                type="number"
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-lg font-bold dark:border-slate-700 dark:bg-slate-800"
              />
              <label className="block text-xs font-medium">{t.scrap}</label>
              <input
                type="number"
                value={scrap}
                onChange={(e) => setScrap(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-lg font-bold dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                onClick={() => outputMut.mutate()}
                className="w-full h-14 rounded-2xl bg-brand-600 text-white text-base font-bold"
              >
                {t.submit}
              </button>
            </Card>
          </div>
        ) : (
          /* MANAGER / LINE BOARD */
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(boardQuery.data?.lines ?? []).map((line) => (
                <Card key={line.id} className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold">{line.name}</div>
                      <div className="text-xs text-slate-500">
                        {line.code} · In-charge: {line.inCharge?.fullName ?? 'Unassigned'}
                      </div>
                    </div>
                    <Badge
                      variant={
                        line.status === 'RUNNING'
                          ? 'success'
                          : line.status === 'ISSUE'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {line.status}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                      <div className="text-slate-500">Output / Target</div>
                      <div className="font-semibold">
                        {line.actualUnits} / {line.targetUnits}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                      <div className="text-slate-500">QC Pass Rate</div>
                      <div className="font-semibold">{line.qcPassRatePct}%</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                      <div className="text-slate-500">Scrap</div>
                      <div className="font-semibold">{line.scrapUnits}</div>
                    </div>
                  </div>
                  {user?.grants[PERMISSIONS.PRODUCTION_MANAGE] && (
                    <div className="flex gap-1.5">
                      {(['RUNNING', 'IDLE', 'ISSUE', 'MAINTENANCE'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => statusMut.mutate({ id: line.id, status: st })}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700"
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </Card>
              ))}
            </div>

            <Card className="p-5 space-y-3">
              <h2 className="text-sm font-semibold">Record Shift Production Output</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <select
                  value={selectedLineId}
                  onChange={(e) => setSelectedLineId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {(boardQuery.data?.lines ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedShiftId}
                  onChange={(e) => setSelectedShiftId(e.target.value)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {(boardQuery.data?.shifts ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  value={units}
                  onChange={(e) => setUnits(e.target.value)}
                  placeholder="Units"
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => outputMut.mutate()}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white"
                >
                  Log Output
                </button>
              </div>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
