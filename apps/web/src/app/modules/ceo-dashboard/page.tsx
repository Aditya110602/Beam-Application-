'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Download, ExternalLink, Users } from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import type { CeoDepartmentEmployee, CeoOverview } from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';
import { getOdooUrl } from '@/lib/odoo';

export default function CeoDashboardPage() {
  const { user, apiFetch } = useAuth();
  const [days, setDays] = useState(30);
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['ceo-overview', days],
    queryFn: () => apiFetch<CeoOverview>(`/ceo/overview?days=${days}`),
    enabled: Boolean(user),
    refetchInterval: 45_000,
  });

  const drilldownQuery = useQuery({
    queryKey: ['ceo-drilldown', selectedDeptId],
    queryFn: () => apiFetch<CeoDepartmentEmployee[]>(`/ceo/departments/${selectedDeptId}/drilldown`),
    enabled: Boolean(user && selectedDeptId),
  });

  const handleExport = async () => {
    const res = await apiFetch<{ filename: string; csv: string }>(`/ceo/export?days=${days}`);
    const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const data = overviewQuery.data;
  const odooUrl = getOdooUrl();

  return (
    <AppShell title="CEO Command Dashboard">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-xl px-3 py-1.5 text-xs font-medium ${
                  days === d
                    ? 'bg-brand-600 text-white'
                    : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                }`}
              >
                Last {d}d
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {user?.primaryRoleCode === 'CEO' && odooUrl && (
              <a
                href={odooUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-700"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Odoo ERP
              </a>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
            >
              <Download className="h-3.5 w-3.5" /> Export Audited CSV
            </button>
          </div>
        </div>

        {overviewQuery.error ? (
          <ErrorState
            message={(overviewQuery.error as Error).message}
            onRetry={() => overviewQuery.refetch()}
          />
        ) : !data ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <>
            {/* KPI Grid */}
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Card className="p-4">
                <div className="text-xs text-slate-500">Active Employees</div>
                <div className="mt-1 text-2xl font-bold">{data.kpis.activeEmployees}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Tasks Done / Total</div>
                <div className="mt-1 text-2xl font-bold">
                  {data.kpis.doneTasks} / {data.kpis.totalTasks}
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Units Produced</div>
                <div className="mt-1 text-2xl font-bold">{data.kpis.totalUnitsProduced}</div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Paid Revenue (INR)</div>
                <div className="mt-1 text-2xl font-bold">
                  ₹{Number(data.kpis.revenuePaidInr).toLocaleString()}
                </div>
              </Card>
            </div>

            {/* Alerts */}
            {data.alerts.length > 0 && (
              <Card className="p-5 space-y-2 border-amber-200 dark:border-amber-900">
                <h2 className="text-sm font-semibold flex items-center gap-2 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" /> Executive Alerts
                </h2>
                {data.alerts.map((al, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-xs dark:bg-amber-950/30"
                  >
                    <div>
                      <strong>{al.title}:</strong> {al.detail}
                    </div>
                    <Badge variant={al.severity === 'high' ? 'danger' : 'warning'}>
                      {al.severity}
                    </Badge>
                  </div>
                ))}
              </Card>
            )}

            {/* Department Comparison Chart & Drill-down */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold">Department Task Completion</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.deptComparison}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="code" fontSize={11} />
                      <YAxis fontSize={11} />
                      <Tooltip />
                      <Bar dataKey="totalTasks" name="Total Tasks" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="completedTasks" name="Completed" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold">Department Comparison (Click to Drill Down)</h2>
                <div className="space-y-2 text-xs">
                  {data.deptComparison.map((d) => (
                    <button
                      key={d.departmentId}
                      type="button"
                      onClick={() => setSelectedDeptId(d.departmentId)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                        selectedDeptId === d.departmentId
                          ? 'border-brand-600 bg-brand-50 dark:bg-brand-700/20'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div>
                        <div className="font-semibold">{d.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {d.headcount} staff · {d.completedTasks}/{d.totalTasks} tasks
                        </div>
                      </div>
                      <Badge variant="brand">
                        Score: {d.avgPerformanceScore ?? 'N/A'}
                      </Badge>
                    </button>
                  ))}
                </div>
              </Card>
            </div>

            {selectedDeptId && (
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Users className="h-4 w-4 text-brand-600" /> Department Drill-Down
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2 pr-4">Employee</th>
                        <th className="py-2 pr-4">Designation</th>
                        <th className="py-2 pr-4">Assigned Tasks</th>
                        <th className="py-2">Latest Snapshot Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(drilldownQuery.data ?? []).map((emp) => {
                        const snap = emp.performanceSnapshots?.[0];
                        return (
                          <tr key={emp.id}>
                            <td className="py-2 pr-4 font-medium">{emp.fullName}</td>
                            <td className="py-2 pr-4">{emp.designation?.title}</td>
                            <td className="py-2 pr-4">{emp._count?.assignedTasks ?? 0}</td>
                            <td className="py-2">
                              {snap?.hasEnoughData
                                ? Number(snap.totalScore).toFixed(1)
                                : 'Not enough data'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
