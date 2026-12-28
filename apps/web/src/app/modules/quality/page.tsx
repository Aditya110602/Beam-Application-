'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import type { QualityOverview } from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

export default function QualityModulePage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    productionLineId: '',
    batchCode: '',
    sampleSize: '25',
    result: 'PASS',
    defectDesc: '',
  });

  const qcQuery = useQuery({
    queryKey: ['qc-overview'],
    queryFn: () => apiFetch<QualityOverview>('/quality/overview'),
    enabled: Boolean(user),
  });

  const inspMut = useMutation({
    mutationFn: () =>
      apiFetch('/quality/inspections', {
        method: 'POST',
        body: JSON.stringify({
          productionLineId: form.productionLineId || qcQuery.data?.lines?.[0]?.id,
          batchCode: form.batchCode,
          sampleSize: Number(form.sampleSize),
          result: form.result,
          checklistJson: { visualCheck: true, toleranceCheck: form.result === 'PASS' },
          ...(form.result !== 'PASS' && form.defectDesc
            ? {
                defect: {
                  category: 'Assembly Tolerance',
                  severity: 'MAJOR',
                  quantity: 1,
                  description: form.defectDesc,
                },
              }
            : {}),
        }),
      }),
    onSuccess: () => {
      setForm((s) => ({ ...s, batchCode: '', defectDesc: '' }));
      queryClient.invalidateQueries({ queryKey: ['qc-overview'] });
    },
  });

  return (
    <AppShell title="Quality Control & Non-Conformance">
      <div className="mx-auto max-w-6xl space-y-6">
        {qcQuery.error ? (
          <ErrorState message={(qcQuery.error as Error).message} onRetry={() => qcQuery.refetch()} />
        ) : !qcQuery.data ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card className="p-4">
                <div className="text-xs text-slate-500">Total Inspections</div>
                <div className="mt-1 text-2xl font-bold">{qcQuery.data.summary.totalInspections}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Pass Rate</div>
                <div className="mt-1 text-2xl font-bold text-emerald-600">
                  {qcQuery.data.summary.passRatePct}%
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Open Defects</div>
                <div className="mt-1 text-2xl font-bold text-red-600">
                  {qcQuery.data.summary.openDefects}
                </div>
              </Card>
            </div>

            <Card className="p-5 space-y-3">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand-600" /> Log Quality Inspection
              </h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <select
                  value={form.productionLineId}
                  onChange={(e) => setForm((s) => ({ ...s, productionLineId: e.target.value }))}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  {(qcQuery.data.lines ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Batch Code (e.g. B-104)"
                  value={form.batchCode}
                  onChange={(e) => setForm((s) => ({ ...s, batchCode: e.target.value }))}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <select
                  value={form.result}
                  onChange={(e) => setForm((s) => ({ ...s, result: e.target.value }))}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="PASS">PASS</option>
                  <option value="REWORK_REQUIRED">REWORK_REQUIRED</option>
                  <option value="FAIL">FAIL</option>
                </select>
                <button
                  type="button"
                  onClick={() => inspMut.mutate()}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white"
                >
                  Record Inspection
                </button>
              </div>
              {form.result !== 'PASS' && (
                <input
                  placeholder="Defect description..."
                  value={form.defectDesc}
                  onChange={(e) => setForm((s) => ({ ...s, defectDesc: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              )}
            </Card>

            <Card className="p-5 space-y-2 text-xs">
              <h2 className="text-sm font-semibold mb-2">Recent Inspections &amp; Defects</h2>
              {(qcQuery.data.inspections ?? []).map((ins) => (
                <div key={ins.id} className="flex justify-between border-b border-slate-100 py-2 dark:border-slate-800">
                  <span>
                    <strong>{ins.batchCode}</strong> · {ins.productionLine?.name} (Sample {ins.sampleSize})
                  </span>
                  <Badge variant={ins.result === 'PASS' ? 'success' : 'danger'}>{ins.result}</Badge>
                </div>
              ))}
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
