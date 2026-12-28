'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@orgflow/shared';
import { Check, Landmark, Lock, X } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import type { AccountsOverview } from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

export default function AccountsModulePage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [inv, setInv] = useState({ invoiceNumber: '', customerName: '', amount: '' });
  const [exp, setExp] = useState({ category: 'Supplies', description: '', amount: '' });
  const [pay, setPay] = useState({ periodLabel: '', totalAmount: '', employeeCount: '' });

  const accQuery = useQuery({
    queryKey: ['accounts-overview'],
    queryFn: () => apiFetch<AccountsOverview>('/accounts/overview'),
    enabled: Boolean(user),
  });

  const invMut = useMutation({
    mutationFn: () => {
      const now = new Date();
      const due = new Date(now.getTime() + 15 * 86400_000);
      return apiFetch('/accounts/invoices', {
        method: 'POST',
        body: JSON.stringify({
          invoiceNumber: inv.invoiceNumber,
          customerName: inv.customerName,
          issueDate: now.toISOString(),
          dueDate: due.toISOString(),
          amount: Number(inv.amount),
          currency: 'INR',
        }),
      });
    },
    onSuccess: () => {
      setInv({ invoiceNumber: '', customerName: '', amount: '' });
      queryClient.invalidateQueries({ queryKey: ['accounts-overview'] });
    },
  });

  const expMut = useMutation({
    mutationFn: () =>
      apiFetch('/accounts/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category: exp.category,
          description: exp.description,
          amount: Number(exp.amount),
          currency: 'INR',
          expenseDate: new Date().toISOString(),
        }),
      }),
    onSuccess: () => {
      setExp({ category: 'Supplies', description: '', amount: '' });
      queryClient.invalidateQueries({ queryKey: ['accounts-overview'] });
    },
  });

  const reviewExpMut = useMutation({
    mutationFn: ({ id, approved }: { id: string; approved: boolean }) =>
      apiFetch(`/accounts/expenses/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ approved }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['accounts-overview'] }),
  });

  const payrollMut = useMutation({
    mutationFn: () => {
      const now = new Date();
      return apiFetch('/accounts/payroll', {
        method: 'POST',
        body: JSON.stringify({
          periodLabel: pay.periodLabel,
          periodStart: new Date(now.getTime() - 30 * 86400_000).toISOString(),
          periodEnd: now.toISOString(),
          totalAmount: Number(pay.totalAmount),
          employeeCount: Number(pay.employeeCount),
        }),
      });
    },
    onSuccess: () => {
      setPay({ periodLabel: '', totalAmount: '', employeeCount: '' });
      queryClient.invalidateQueries({ queryKey: ['accounts-overview'] });
    },
  });

  return (
    <AppShell title="Accounts, Finance & Payroll">
      <div className="mx-auto max-w-6xl space-y-6">
        {accQuery.error ? (
          <ErrorState message={(accQuery.error as Error).message} onRetry={() => accQuery.refetch()} />
        ) : !accQuery.data ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card className="p-4">
                <div className="text-xs text-slate-500">Total Invoiced</div>
                <div className="mt-1 text-2xl font-bold">
                  ₹{Number(accQuery.data.summary.totalInvoiced).toLocaleString()}
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Paid Invoices</div>
                <div className="mt-1 text-2xl font-bold text-emerald-600">
                  ₹{Number(accQuery.data.summary.totalPaid).toLocaleString()}
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-xs text-slate-500">Total Expenses</div>
                <div className="mt-1 text-2xl font-bold">
                  ₹{Number(accQuery.data.summary.totalExpenses).toLocaleString()}
                </div>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-brand-600" /> Invoices
                </h2>
                {user?.grants[PERMISSIONS.ACCOUNTS_MANAGE] && (
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      placeholder="INV-2026-01"
                      value={inv.invoiceNumber}
                      onChange={(e) => setInv((s) => ({ ...s, invoiceNumber: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      placeholder="Customer"
                      value={inv.customerName}
                      onChange={(e) => setInv((s) => ({ ...s, customerName: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="number"
                      placeholder="Amount"
                      value={inv.amount}
                      onChange={(e) => setInv((s) => ({ ...s, amount: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => invMut.mutate()}
                      className="col-span-3 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Issue Invoice
                    </button>
                  </div>
                )}
                <div className="space-y-1.5 text-xs">
                  {(accQuery.data.invoices ?? []).map((i) => (
                    <div key={i.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <span>
                        <strong>{i.invoiceNumber}</strong> · {i.customerName}
                      </span>
                      <span>
                        ₹{Number(i.amount).toLocaleString()} <Badge>{i.status}</Badge>
                      </span>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold">Expenses</h2>
                {user?.grants[PERMISSIONS.ACCOUNTS_MANAGE] && (
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      placeholder="Category"
                      value={exp.category}
                      onChange={(e) => setExp((s) => ({ ...s, category: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      placeholder="Description"
                      value={exp.description}
                      onChange={(e) => setExp((s) => ({ ...s, description: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="number"
                      placeholder="Amount"
                      value={exp.amount}
                      onChange={(e) => setExp((s) => ({ ...s, amount: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => expMut.mutate()}
                      className="col-span-3 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Log Expense
                    </button>
                  </div>
                )}
                <div className="space-y-1.5 text-xs">
                  {(accQuery.data.expenses ?? []).map((e) => (
                    <div key={e.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <span>
                        <strong>{e.category}</strong> · {e.description} (₹{Number(e.amount).toLocaleString()})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge>{e.status}</Badge>
                        {e.status === 'SUBMITTED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => reviewExpMut.mutate({ id: e.id, approved: true })}
                              className="rounded bg-emerald-600 p-1 text-white"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => reviewExpMut.mutate({ id: e.id, approved: false })}
                              className="rounded bg-red-600 p-1 text-white"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            {/* Encrypted Payroll Runs */}
            {accQuery.data.canViewPayroll && (
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Lock className="h-4 w-4 text-brand-600" /> Payroll Runs (AES-256-GCM Encrypted)
                </h2>
                {user?.grants[PERMISSIONS.PAYROLL_PROCESS] && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      placeholder="Period (e.g. 2026-12)"
                      value={pay.periodLabel}
                      onChange={(e) => setPay((s) => ({ ...s, periodLabel: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="number"
                      placeholder="Total INR"
                      value={pay.totalAmount}
                      onChange={(e) => setPay((s) => ({ ...s, totalAmount: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <input
                      type="number"
                      placeholder="Employees"
                      value={pay.employeeCount}
                      onChange={(e) => setPay((s) => ({ ...s, employeeCount: e.target.value }))}
                      className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => payrollMut.mutate()}
                      className="rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Run Payroll
                    </button>
                  </div>
                )}
                <div className="space-y-1.5 text-xs">
                  {(accQuery.data.payrollRuns ?? []).map((p) => (
                    <div key={p.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <span>
                        <strong>{p.periodLabel}</strong> ({p.employeeCount} employees)
                      </span>
                      <span>
                        ₹{Number(p.totalAmount ?? 0).toLocaleString()} · <Badge variant="success">{p.status}</Badge>
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
