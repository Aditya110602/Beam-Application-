'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Truck } from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, ErrorState, Skeleton } from '@/components/ui/primitives';
import type { OperationsOverview } from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

export default function OperationsModulePage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const [item, setItem] = useState({ sku: '', name: '', category: 'Components', quantity: '100', reorderLevel: '20' });

  const opsQuery = useQuery({
    queryKey: ['ops-overview'],
    queryFn: () => apiFetch<OperationsOverview>('/operations/overview'),
    enabled: Boolean(user),
  });

  const addItemMut = useMutation({
    mutationFn: () =>
      apiFetch('/operations/inventory', {
        method: 'POST',
        body: JSON.stringify({
          ...item,
          quantity: Number(item.quantity),
          reorderLevel: Number(item.reorderLevel),
        }),
      }),
    onSuccess: () => {
      setItem({ sku: '', name: '', category: 'Components', quantity: '100', reorderLevel: '20' });
      queryClient.invalidateQueries({ queryKey: ['ops-overview'] });
    },
  });

  return (
    <AppShell title="Operations, Inventory & Procurement">
      <div className="mx-auto max-w-6xl space-y-6">
        {opsQuery.error ? (
          <ErrorState message={(opsQuery.error as Error).message} onRetry={() => opsQuery.refetch()} />
        ) : !opsQuery.data ? (
          <Skeleton className="h-48 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Package className="h-4 w-4 text-brand-600" /> Inventory Items
                </h2>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    placeholder="SKU"
                    value={item.sku}
                    onChange={(e) => setItem((s) => ({ ...s, sku: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    placeholder="Item Name"
                    value={item.name}
                    onChange={(e) => setItem((s) => ({ ...s, name: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="number"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => setItem((s) => ({ ...s, quantity: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => addItemMut.mutate()}
                    className="col-span-3 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Add Inventory SKU
                  </button>
                </div>
                <div className="space-y-1.5 text-xs">
                  {(opsQuery.data.inventoryItems ?? []).map((inv) => (
                    <div key={inv.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <span>
                        <strong>{inv.sku}</strong> · {inv.name}
                      </span>
                      <Badge variant={inv.quantity <= inv.reorderLevel ? 'danger' : 'success'}>
                        {inv.quantity} {inv.unit}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Truck className="h-4 w-4 text-brand-600" /> Vendors &amp; Purchase Orders
                </h2>
                <div className="space-y-1.5 text-xs">
                  {(opsQuery.data.purchaseOrders ?? []).map((po) => (
                    <div key={po.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                      <span>
                        <strong>{po.poNumber}</strong> · {po.vendor?.name}
                      </span>
                      <span>
                        ₹{Number(po.totalAmount).toLocaleString()} · <Badge>{po.status}</Badge>
                      </span>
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
