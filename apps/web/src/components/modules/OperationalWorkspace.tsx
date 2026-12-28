'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LAUNCHER_MODULES, PERMISSIONS } from '@orgflow/shared';
import { ArrowLeft, ArrowUpRight, CheckCircle2, CircleAlert, Factory, FileText, Package, Plus, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import Link from 'next/link';
import type { FormEvent } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';

type Slug = 'ceo-dashboard' | 'rnd' | 'production' | 'quality' | 'operations' | 'accounts';
type MutationBody = Record<string, string | number | null>;
interface StatusCountRow { status: string; count: number }
interface ProjectSprintRow { id: string; name: string; status: string; _count: { tasks: number } }
interface ProjectRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: string;
  department: { name: string };
  sprints: ProjectSprintRow[];
  _count: { tasks: number };
}
interface ProductionLineRow {
  id: string;
  code: string;
  name: string;
  status: string;
  department: { name: string };
  inCharge: { fullName: string } | null;
  _count: { outputs: number };
}
interface ShiftRow { id: string; name: string; startTime: string; endTime: string }
interface ProductionTargetRow {
  id: string;
  targetDate: string;
  targetUnits: number;
  productionLine: { name: string };
  shift: { name: string };
}
interface ProductionOutputRow {
  id: string;
  recordedAt: string;
  unitsProduced: number;
  scrapUnits: number;
  productionLine: { name: string };
  shift: { name: string };
  operator: { fullName: string };
}
interface InspectionRow {
  id: string;
  batchCode: string;
  inspectedAt: string;
  sampleSize: number;
  result: string;
  productionLine: { name: string };
  inspector: { fullName: string };
  _count: { defects: number };
}
interface DefectRow {
  id: string;
  category: string;
  severity: string;
  quantity: number;
  description: string;
  correctiveAction: string | null;
  resolvedAt: string | null;
  inspection: { batchCode: string; productionLine: { name: string } };
}
interface InventoryRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  quantity: number;
  reorderLevel: number;
  unit: string;
  location: string | null;
}
interface VendorRow {
  id: string;
  code: string;
  name: string;
  contactEmail: string | null;
  phone: string | null;
}
interface PurchaseOrderRow {
  id: string;
  poNumber: string;
  totalAmount: string | number;
  expectedDate: string | null;
  status: string;
  vendor: { name: string };
}
interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  customerName: string;
  dueDate: string;
  amount: string | number;
  currency: string;
  status: string;
}
interface ExpenseRow {
  id: string;
  category: string;
  description: string;
  expenseDate: string;
  amount: string | number;
  currency: string;
  status: string;
  submitter: { fullName: string };
}
interface PayrollRow {
  id: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  employeeCount: number;
  status: string;
}
type WorkspaceData = {
  metrics?: Record<string, string | number>;
  departments?: Array<{ id: string; name: string; _count: { users: number; projects: number; productionLines: number } }>;
  tasksByStatus?: StatusCountRow[];
  productionByStatus?: StatusCountRow[];
  projects?: ProjectRow[];
  lines?: ProductionLineRow[];
  shifts?: ShiftRow[];
  targets?: ProductionTargetRow[];
  outputs?: ProductionOutputRow[];
  inspections?: InspectionRow[];
  defects?: DefectRow[];
  items?: InventoryRow[];
  vendors?: VendorRow[];
  purchaseOrders?: PurchaseOrderRow[];
  invoices?: InvoiceRow[];
  expenses?: ExpenseRow[];
  payrollRuns?: PayrollRow[];
};

const titles: Record<Slug, string> = {
  'ceo-dashboard': 'CEO Command',
  rnd: 'R&D Studio',
  production: 'Production',
  quality: 'Quality Control',
  operations: 'Operations',
  accounts: 'Accounts & Finance',
};

export function OperationalWorkspace({ slug }: { slug: Slug }) {
  const moduleDefinition = LAUNCHER_MODULES.find((item) => item.id === slug);
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['workspace', slug];
  const query = useQuery({ queryKey, queryFn: () => apiFetch<WorkspaceData>(`/workspaces/${slug}`) });
  const mutation = useMutation({
    mutationFn: async ({ method, id, body }: { method: 'POST' | 'PATCH'; id?: string; body: MutationBody }) =>
      apiFetch(`/workspaces/${slug}${id ? `/${id}` : ''}`, { method, body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  });
  const data = query.data;
  const can = (permission: string) => Boolean(user?.grants[permission]);
  const canManage = {
    rnd: can(PERMISSIONS.RND_PROJECT_MANAGE),
    production: can(PERMISSIONS.PRODUCTION_MANAGE),
    quality: can(PERMISSIONS.QUALITY_MANAGE),
    operations: can(PERMISSIONS.OPERATIONS_MANAGE),
    accounts: can(PERMISSIONS.ACCOUNTS_MANAGE),
  }[slug as Exclude<Slug, 'ceo-dashboard'>];

  const create = (event: FormEvent<HTMLFormElement>, action: string) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget).entries());
    const numeric = new Set(['unitsProduced', 'scrapUnits', 'sampleSize', 'quantity', 'reorderLevel', 'totalAmount', 'amount', 'targetUnits', 'employeeCount']);
    const body: MutationBody = { action };
    for (const [key, value] of Object.entries(fields)) {
      body[key] = numeric.has(key) ? Number(value) : typeof value === 'string' && value ? value : null;
    }
    mutation.mutate({ method: 'POST', body });
    event.currentTarget.reset();
  };

  const update = (id: string, action: string, values: MutationBody) => {
    mutation.mutate({ method: 'PATCH', id, body: { action, ...values } });
  };

  return (
    <AppShell title={moduleDefinition?.title ?? titles[slug]}>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/launcher" className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-brand-700"><ArrowLeft className="h-3.5 w-3.5" />App Launcher</Link>
            <h1 className="text-2xl font-semibold tracking-tight">{titles[slug]}</h1>
            <p className="mt-1 text-sm text-slate-500">{moduleDefinition?.description}</p>
          </div>
          <Badge variant="success">Active workspace</Badge>
        </div>

        {mutation.error && <ErrorState message={(mutation.error as Error).message} />}
        {query.isLoading ? <div className="grid gap-4 md:grid-cols-3">{[1, 2, 3].map((item) => <Skeleton key={item} className="h-28" />)}</div> : query.error ? <ErrorState message={(query.error as Error).message} onRetry={() => query.refetch()} /> : data && (
          <>
            {slug === 'ceo-dashboard' && <ExecutivePanel data={data} />}
            {slug === 'rnd' && <RndPanel data={data} canManage={canManage} onCreate={create} busy={mutation.isPending} />}
            {slug === 'production' && <ProductionPanel data={data} canManage={canManage} onCreate={create} onUpdate={update} busy={mutation.isPending} />}
            {slug === 'quality' && <QualityPanel data={data} canManage={canManage} canInspect={can(PERMISSIONS.QUALITY_INSPECT)} onCreate={create} onUpdate={update} busy={mutation.isPending} />}
            {slug === 'operations' && <OperationsPanel data={data} canManage={canManage} onCreate={create} busy={mutation.isPending} />}
            {slug === 'accounts' && <AccountsPanel data={data} canManage={canManage} canSubmitExpense={can(PERMISSIONS.ACCOUNTS_VIEW) || can(PERMISSIONS.ACCOUNTS_MANAGE)} canProcessPayroll={can(PERMISSIONS.PAYROLL_PROCESS)} onCreate={create} onUpdate={update} busy={mutation.isPending} />}
          </>
        )}
        <div className="flex items-center gap-2 text-[11px] text-slate-400"><ShieldCheck className="h-3.5 w-3.5" />Data and actions are restricted by your role permissions and access scope.</div>
      </div>
    </AppShell>
  );
}

function ExecutivePanel({ data }: { data: WorkspaceData }) {
  const metrics = data.metrics ?? {};
  const rows = [
    ['Active employees', metrics.activeEmployees ?? 0],
    ['Active projects', metrics.activeProjects ?? 0],
    ['Open quality defects', metrics.openDefects ?? 0],
    ['Outstanding invoices', metrics.outstandingInvoices ?? 0],
  ];
  return <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{rows.map(([label, value]) => <Card key={label} className="p-5"><div className="text-xs text-slate-500">{label}</div><div className="mt-2 text-3xl font-semibold">{value}</div>{label === 'Outstanding invoices' && <div className="mt-1 text-xs text-slate-500">₹{metrics.outstandingAmount ?? '0'} outstanding</div>}</Card>)}</div>
    <div className="grid gap-4 lg:grid-cols-2"><Card className="p-5"><SectionTitle icon={<Users />} title="Departments" /><div className="mt-4 space-y-2">{(data.departments ?? []).map((item) => <div key={item.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-3 text-sm dark:bg-slate-800/60"><span className="font-medium">{item.name}</span><span className="text-xs text-slate-500">{item._count.users} people · {item._count.projects} projects · {item._count.productionLines} lines</span></div>)}</div></Card>
      <div className="space-y-4"><Breakdown title="Tasks by status" rows={data.tasksByStatus ?? []} /><Breakdown title="Production lines" rows={data.productionByStatus ?? []} /></div></div>
  </>;
}

function RndPanel({ data, canManage, onCreate, busy }: { data: WorkspaceData; canManage: boolean; onCreate: (e: FormEvent<HTMLFormElement>, action: string) => void; busy: boolean }) {
  return <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_350px]">
    <Card className="p-5"><SectionTitle icon={<ArrowUpRight />} title="Projects" count={(data.projects ?? []).length} />{!data.projects?.length ? <EmptyState title="No projects in scope" description="Projects you can access will appear here." /> : <div className="mt-4 grid gap-3 md:grid-cols-2">{data.projects.map((project) => <div key={project.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"><div className="flex items-start justify-between gap-3"><div><div className="font-semibold">{project.name}</div><div className="mt-1 text-xs text-slate-500">{project.code} · {project.department.name}</div></div><Badge variant={project.status === 'ACTIVE' ? 'success' : 'neutral'}>{project.status}</Badge></div>{project.description && <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">{project.description}</p>}<div className="mt-4 flex justify-between text-xs text-slate-500"><span>{project._count.tasks} tasks</span><span>{project.sprints.length} sprints</span></div>{project.sprints.length > 0 && <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">{project.sprints.map((sprint) => <div key={sprint.id} className="flex justify-between py-1 text-xs"><span>{sprint.name}</span><span className="text-slate-500">{sprint._count.tasks} tasks · {sprint.status}</span></div>)}</div>}</div>)}</div>}</Card>
    {canManage && <div className="space-y-4"><CreateCard title="New project" busy={busy} onSubmit={(event) => onCreate(event, 'project')}><Field label="Project code"><input required name="code" placeholder="RND-2026-01" /></Field><Field label="Project name"><input required name="name" placeholder="Project name" /></Field><Field label="Description"><textarea name="description" rows={3} placeholder="Project goal and context" /></Field><SubmitButton busy={busy}>Create project</SubmitButton></CreateCard><CreateCard title="Plan sprint" busy={busy} onSubmit={(event) => onCreate(event, 'sprint')}><Field label="Project"><select required name="projectId"><option value="">Select project</option>{(data.projects ?? []).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></Field><Field label="Sprint name"><input required name="name" placeholder="Sprint 1" /></Field><div className="grid grid-cols-2 gap-3"><Field label="Start date"><input required type="date" name="startDate" /></Field><Field label="End date"><input required type="date" name="endDate" /></Field></div><Field label="Goal"><input name="goal" /></Field><SubmitButton busy={busy}>Create sprint</SubmitButton></CreateCard></div>}
  </div>;
}

function ProductionPanel({ data, canManage, onCreate, onUpdate, busy }: { data: WorkspaceData; canManage: boolean; onCreate: (e: FormEvent<HTMLFormElement>, action: string) => void; onUpdate: (id: string, action: string, values: MutationBody) => void; busy: boolean }) {
  return <div className="space-y-4"><div className="grid gap-4 xl:grid-cols-[1.15fr_.85fr]">
    <Card className="p-5"><SectionTitle icon={<Factory />} title="Production lines" count={(data.lines ?? []).length} /><div className="mt-4 grid gap-3 sm:grid-cols-2">{(data.lines ?? []).map((line) => <div key={line.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800"><div className="flex items-start justify-between gap-3"><div><div className="font-semibold">{line.name}</div><div className="mt-1 text-xs text-slate-500">{line.code} · {line.department.name}</div></div><Badge variant={line.status === 'RUNNING' ? 'success' : line.status === 'ISSUE' ? 'danger' : 'neutral'}>{line.status}</Badge></div><div className="mt-4 flex justify-between text-xs text-slate-500"><span>In charge: {line.inCharge?.fullName ?? 'Unassigned'}</span><span>{line._count.outputs} output logs</span></div>{canManage && <select aria-label={`Set ${line.name} status`} disabled={busy} value={line.status} onChange={(event) => onUpdate(line.id, 'status', { status: event.target.value })} className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900">{['RUNNING', 'IDLE', 'ISSUE', 'MAINTENANCE'].map((status) => <option key={status}>{status}</option>)}</select>}</div>)}</div></Card>
    {canManage && <div className="space-y-4"><CreateCard title="Record shift output" busy={busy} onSubmit={(event) => onCreate(event, 'output')}><Field label="Line"><select required name="productionLineId"><option value="">Select line</option>{(data.lines ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><Field label="Shift"><select required name="shiftId"><option value="">Select shift</option>{(data.shifts ?? []).map((item) => <option key={item.id} value={item.id}>{item.name} ({item.startTime}–{item.endTime})</option>)}</select></Field><div className="grid grid-cols-2 gap-3"><Field label="Units produced"><input required type="number" min="0" name="unitsProduced" /></Field><Field label="Scrap units"><input type="number" min="0" name="scrapUnits" defaultValue="0" /></Field></div><Field label="Notes"><input name="notes" /></Field><SubmitButton busy={busy}>Save output</SubmitButton></CreateCard><CreateCard title="Set shift target" busy={busy} onSubmit={(event) => onCreate(event, 'target')}><Field label="Line"><select required name="productionLineId"><option value="">Select line</option>{(data.lines ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><Field label="Shift"><select required name="shiftId"><option value="">Select shift</option>{(data.shifts ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><Field label="Date"><input required type="date" name="targetDate" /></Field><Field label="Target units"><input required type="number" min="1" name="targetUnits" /></Field><SubmitButton busy={busy}>Save target</SubmitButton></CreateCard></div>}
  </div><div className="grid gap-4 xl:grid-cols-2"><RecordList title="Recent output" rows={data.outputs ?? []} empty="No output has been recorded yet." primary={(r) => `${r.unitsProduced} units · ${r.productionLine.name}`} secondary={(r) => `${r.shift.name} · ${r.operator.fullName} · ${dateTime(r.recordedAt)}`} badge={(r) => `${r.scrapUnits} scrap`} /><RecordList title="Shift targets" rows={data.targets ?? []} empty="No shift targets are set." primary={(r) => `${r.productionLine.name} · ${r.shift.name}`} secondary={(r) => `${r.targetUnits} units · ${dateOnly(r.targetDate)}`} /></div></div>;
}

function QualityPanel({ data, canManage, canInspect, onCreate, onUpdate, busy }: { data: WorkspaceData; canManage: boolean; canInspect: boolean; onCreate: (e: FormEvent<HTMLFormElement>, action: string) => void; onUpdate: (id: string, action: string, values: MutationBody) => void; busy: boolean }) {
  return <div className="space-y-4"><div className="grid gap-4 xl:grid-cols-[1fr_350px]">
    <Card className="p-5"><SectionTitle icon={<ShieldCheck />} title="Inspections" count={(data.inspections ?? []).length} />{!data.inspections?.length ? <EmptyState title="No inspections yet" description="Log a batch inspection to start the quality record." /> : <div className="mt-4 space-y-2">{data.inspections.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><div><div className="font-medium">{row.batchCode}<span className="ml-2 text-xs font-normal text-slate-500">{row.productionLine.name} · {row.inspector.fullName}</span></div><div className="mt-1 text-xs text-slate-500">Sample {row.sampleSize} · {dateTime(row.inspectedAt)} · {row._count.defects} defects</div></div><Badge variant={row.result === 'PASS' ? 'success' : row.result === 'FAIL' ? 'danger' : 'warning'}>{row.result}</Badge></div>)}</div>}</Card>
    {canInspect && <CreateCard title="Log inspection" busy={busy} onSubmit={(event) => onCreate(event, 'inspection')}><Field label="Production line"><select required name="productionLineId"><option value="">Select line</option>{(data.lines ?? []).map((line) => <option key={line.id} value={line.id}>{line.name} ({line.code})</option>)}</select></Field><Field label="Batch code"><input required name="batchCode" /></Field><div className="grid grid-cols-2 gap-3"><Field label="Sample size"><input required type="number" min="1" name="sampleSize" /></Field><Field label="Result"><select name="result"><option>PASS</option><option>FAIL</option><option>REWORK_REQUIRED</option></select></Field></div><Field label="Notes"><input name="notes" /></Field><SubmitButton busy={busy}>Save inspection</SubmitButton></CreateCard>}
  </div><Card className="p-5"><SectionTitle icon={<CircleAlert />} title="Defect log" count={(data.defects ?? []).filter((item) => !item.resolvedAt).length} />{!data.defects?.length ? <EmptyState title="No defects recorded" description="Defects found during inspections will appear here." /> : <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">{data.defects.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{row.category}</span><Badge variant={row.severity === 'CRITICAL' ? 'danger' : row.severity === 'MAJOR' ? 'warning' : 'neutral'}>{row.severity}</Badge>{row.resolvedAt && <Badge variant="success">Resolved</Badge>}</div><div className="mt-1 text-xs text-slate-500">{row.inspection.batchCode} · {row.inspection.productionLine.name} · Qty {row.quantity}</div><div className="mt-1 text-xs">{row.description}</div>{row.correctiveAction && <div className="mt-1 text-xs text-emerald-700">Action: {row.correctiveAction}</div>}</div>{canManage && !row.resolvedAt && <button type="button" disabled={busy} onClick={() => { const correctiveAction = window.prompt('Enter the corrective action taken'); if (correctiveAction?.trim()) onUpdate(row.id, 'resolve-defect', { correctiveAction }); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800">Resolve</button>}</div>)}</div>}</Card>{canManage && <CreateCard title="Log defect" busy={busy} onSubmit={(event) => onCreate(event, 'defect')}><Field label="Inspection"><select required name="inspectionId"><option value="">Select inspection</option>{(data.inspections ?? []).map((item) => <option key={item.id} value={item.id}>{item.batchCode} · {item.productionLine.name}</option>)}</select></Field><div className="grid grid-cols-2 gap-3"><Field label="Category"><input required name="category" /></Field><Field label="Severity"><select name="severity"><option>MINOR</option><option>MAJOR</option><option>CRITICAL</option></select></Field></div><Field label="Quantity"><input required type="number" min="1" name="quantity" defaultValue="1" /></Field><Field label="Description"><textarea required minLength={3} name="description" rows={3} /></Field><SubmitButton busy={busy}>Save defect</SubmitButton></CreateCard>}</div>;
}

function OperationsPanel({ data, canManage, onCreate, busy }: { data: WorkspaceData; canManage: boolean; onCreate: (e: FormEvent<HTMLFormElement>, action: string) => void; busy: boolean }) {
  return <div className="space-y-4"><div className="grid gap-4 xl:grid-cols-2"><Card className="p-5"><SectionTitle icon={<Package />} title="Inventory" count={(data.items ?? []).length} />{!data.items?.length ? <EmptyState title="No inventory items in scope" description="Add an item to begin tracking stock." /> : <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">{data.items.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 py-3"><div><div className="font-medium">{item.name}</div><div className="mt-1 text-xs text-slate-500">{item.sku} · {item.category} · {item.location ?? 'No location'}</div></div><div className="text-right"><div className="font-semibold">{item.quantity} <span className="text-xs font-normal text-slate-500">{item.unit}</span></div>{item.quantity <= item.reorderLevel && <Badge variant="warning">Reorder</Badge>}</div></div>)}</div>}</Card>
    <Card className="p-5"><SectionTitle icon={<FileText />} title="Purchase orders" count={(data.purchaseOrders ?? []).length} />{!data.purchaseOrders?.length ? <EmptyState title="No purchase orders" description="Orders will show their vendor, due date, and status here." /> : <div className="mt-4 space-y-2">{data.purchaseOrders.map((row) => <div key={row.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><div><div className="font-medium">{row.poNumber} · {row.vendor.name}</div><div className="mt-1 text-xs text-slate-500">Due {row.expectedDate ? dateOnly(row.expectedDate) : 'not set'}</div></div><div className="text-right"><div className="font-medium">₹{money(row.totalAmount)}</div><Badge>{row.status}</Badge></div></div>)}</div>}</Card></div>
    {canManage && <div className="grid gap-4 lg:grid-cols-2"><CreateCard title="Add inventory item" busy={busy} onSubmit={(event) => onCreate(event, 'inventory')}><div className="grid grid-cols-2 gap-3"><Field label="SKU"><input required name="sku" /></Field><Field label="Name"><input required name="name" /></Field><Field label="Category"><input required name="category" /></Field><Field label="Unit"><input name="unit" defaultValue="pcs" /></Field><Field label="Quantity"><input required type="number" min="0" name="quantity" /></Field><Field label="Reorder level"><input type="number" min="0" name="reorderLevel" defaultValue="10" /></Field></div><SubmitButton busy={busy}>Save item</SubmitButton></CreateCard><CreateCard title="Create purchase order" busy={busy} onSubmit={(event) => onCreate(event, 'purchase-order')}><Field label="PO number"><input required name="poNumber" /></Field><Field label="Vendor"><select required name="vendorId"><option value="">Select vendor</option>{(data.vendors ?? []).map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</select></Field><Field label="Total amount (INR)"><input required type="number" min="0.01" step="0.01" name="totalAmount" /></Field><Field label="Expected date"><input type="date" name="expectedDate" /></Field><SubmitButton busy={busy}>Create order</SubmitButton></CreateCard></div>}
    <Card className="p-5"><SectionTitle icon={<Users />} title="Vendors" count={(data.vendors ?? []).length} /><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{(data.vendors ?? []).map((vendor) => <div key={vendor.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><div className="font-medium">{vendor.name}</div><div className="mt-1 text-xs text-slate-500">{vendor.code} · {vendor.contactEmail ?? vendor.phone ?? 'No contact details'}</div></div>)}</div></Card></div>;
}

function AccountsPanel({ data, canManage, canSubmitExpense, canProcessPayroll, onCreate, onUpdate, busy }: { data: WorkspaceData; canManage: boolean; canSubmitExpense: boolean; canProcessPayroll: boolean; onCreate: (e: FormEvent<HTMLFormElement>, action: string) => void; onUpdate: (id: string, action: string, values: MutationBody) => void; busy: boolean }) {
  const outstanding = (data.invoices ?? []).filter((row) => ['SENT', 'OVERDUE'].includes(row.status)).reduce((sum, row) => sum + Number(row.amount), 0);
  const pendingExpenses = (data.expenses ?? []).filter((row) => row.status === 'SUBMITTED').length;
  return <div className="space-y-4"><div className="grid gap-3 sm:grid-cols-3"><Metric label="Invoices" value={(data.invoices ?? []).length} /><Metric label="Outstanding" value={`₹${money(outstanding)}`} /><Metric label="Expenses awaiting review" value={pendingExpenses} /></div>
    <div className="grid gap-4 xl:grid-cols-2"><Card className="p-5"><SectionTitle icon={<FileText />} title="Invoices" count={(data.invoices ?? []).length} />{!data.invoices?.length ? <EmptyState title="No invoices" description="Create an invoice to track amount, due date, and payment status." /> : <div className="mt-4 space-y-2">{data.invoices.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><div><div className="font-medium">{row.invoiceNumber} · {row.customerName}</div><div className="mt-1 text-xs text-slate-500">Due {dateOnly(row.dueDate)}</div></div><div className="flex items-center gap-2"><span className="font-medium">{row.currency} {money(row.amount)}</span>{canManage ? <select aria-label={`Set ${row.invoiceNumber} status`} disabled={busy} value={row.status} onChange={(event) => onUpdate(row.id, 'invoice-status', { status: event.target.value })} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900">{['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED'].map((status) => <option key={status}>{status}</option>)}</select> : <Badge>{row.status}</Badge>}</div></div>)}</div>}</Card>
    <Card className="p-5"><SectionTitle icon={<RefreshCw />} title="Expense claims" count={(data.expenses ?? []).length} />{!data.expenses?.length ? <EmptyState title="No expense claims" description="Submitted claims will appear here with their review status." /> : <div className="mt-4 space-y-2">{data.expenses.map((row) => <div key={row.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><div><div className="font-medium">{row.category} · {row.submitter.fullName}</div><div className="mt-1 text-xs text-slate-500">{row.description} · {dateOnly(row.expenseDate)}</div></div><div className="text-right"><div className="font-medium">{row.currency} {money(row.amount)}</div><Badge variant={row.status === 'APPROVED' || row.status === 'PAID' ? 'success' : row.status === 'SUBMITTED' ? 'warning' : 'neutral'}>{row.status}</Badge></div></div>)}</div>}</Card></div>
    {(canManage || canSubmitExpense || canProcessPayroll) && <div className="grid gap-4 lg:grid-cols-2">{canManage && <CreateCard title="Create invoice" busy={busy} onSubmit={(event) => onCreate(event, 'invoice')}><Field label="Invoice number"><input required name="invoiceNumber" /></Field><Field label="Customer"><input required name="customerName" /></Field><div className="grid grid-cols-2 gap-3"><Field label="Issue date"><input required type="date" name="issueDate" /></Field><Field label="Due date"><input required type="date" name="dueDate" /></Field></div><div className="grid grid-cols-2 gap-3"><Field label="Amount"><input required type="number" min="0.01" step="0.01" name="amount" /></Field><Field label="Currency"><input name="currency" defaultValue="INR" /></Field></div><SubmitButton busy={busy}>Create invoice</SubmitButton></CreateCard>}{canSubmitExpense && <CreateCard title="Submit expense" busy={busy} onSubmit={(event) => onCreate(event, 'expense')}><Field label="Category"><input required name="category" placeholder="Travel, equipment…" /></Field><Field label="Description"><input required name="description" /></Field><div className="grid grid-cols-2 gap-3"><Field label="Amount"><input required type="number" min="0.01" step="0.01" name="amount" /></Field><Field label="Expense date"><input required type="date" name="expenseDate" /></Field></div><SubmitButton busy={busy}>Submit expense</SubmitButton></CreateCard>}{canProcessPayroll && <CreateCard title="Process payroll run" busy={busy} onSubmit={(event) => onCreate(event, 'payroll')}><Field label="Period label"><input required name="periodLabel" placeholder="December 2026" /></Field><div className="grid grid-cols-2 gap-3"><Field label="Period start"><input required type="date" name="periodStart" /></Field><Field label="Period end"><input required type="date" name="periodEnd" /></Field></div><div className="grid grid-cols-2 gap-3"><Field label="Total payroll amount"><input required type="number" min="0.01" step="0.01" name="totalAmount" /></Field><Field label="Employee count"><input required type="number" min="1" name="employeeCount" /></Field></div><SubmitButton busy={busy}>Process securely</SubmitButton></CreateCard>}</div>}
    <Card className="p-5"><SectionTitle icon={<CheckCircle2 />} title="Payroll runs" count={(data.payrollRuns ?? []).length} /><p className="mt-1 text-xs text-slate-500">Payroll totals stay encrypted and are not shown in this workspace.</p>{!data.payrollRuns?.length ? <div className="mt-4"><EmptyState title="No payroll runs" description="Authorized payroll runs will appear here by period and processing status." /></div> : <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{data.payrollRuns.map((row) => <div key={row.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60"><div className="font-medium">{row.periodLabel}</div><div className="mt-1 text-xs text-slate-500">{dateOnly(row.periodStart)} to {dateOnly(row.periodEnd)} · {row.employeeCount} people</div><div className="mt-2"><Badge>{row.status}</Badge></div></div>)}</div>}</Card></div>;
}

function Breakdown({ title, rows }: { title: string; rows: StatusCountRow[] }) {
  const max = Math.max(1, ...rows.map((item) => item.count));
  return <Card className="p-5"><SectionTitle title={title} />{!rows.length ? <p className="mt-4 text-xs text-slate-500">No records yet.</p> : <div className="mt-4 space-y-3">{rows.map((row) => <div key={row.status}><div className="mb-1 flex justify-between text-xs"><span>{row.status.replaceAll('_', ' ')}</span><span className="text-slate-500">{row.count}</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${Math.max(4, (row.count / max) * 100)}%` }} /></div></div>)}</div>}</Card>;
}

function RecordList<Row extends { id: string }>({ title, rows, empty, primary, secondary, badge }: { title: string; rows: Row[]; empty: string; primary: (row: Row) => string; secondary: (row: Row) => string; badge?: (row: Row) => string }) {
  return <Card className="p-5"><SectionTitle title={title} count={rows.length} />{!rows.length ? <p className="mt-4 text-xs text-slate-500">{empty}</p> : <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">{rows.slice(0, 8).map((row) => <div key={row.id} className="flex items-center justify-between gap-3 py-3"><div><div className="text-sm font-medium">{primary(row)}</div><div className="mt-1 text-xs text-slate-500">{secondary(row)}</div></div>{badge && <Badge>{badge(row)}</Badge>}</div>)}</div>}</Card>;
}

function CreateCard({ title, onSubmit, busy, children }: { title: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; busy: boolean; children: React.ReactNode }) {
  return <Card className="p-5"><SectionTitle icon={<Plus />} title={title} /><form onSubmit={onSubmit} aria-busy={busy} className="mt-4 space-y-3">{children}</form></Card>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1 text-xs font-medium"><span>{label}</span><div className="workspace-control">{children}</div></label>;
}

function SubmitButton({ children, busy }: { children: React.ReactNode; busy: boolean }) {
  return <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-brand-700 disabled:opacity-50"><Plus className="h-3.5 w-3.5" />{busy ? 'Saving…' : children}</button>;
}

function SectionTitle({ icon, title, count }: { icon?: React.ReactNode; title: string; count?: number }) {
  return <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 text-sm font-semibold">{icon && <span className="text-brand-600 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}{title}</h2>{count !== undefined && <Badge>{count}</Badge>}</div>;
}

function Metric({ label, value }: { label: string; value: React.ReactNode }) {
  return <Card className="p-4"><div className="text-xs text-slate-500">{label}</div><div className="mt-2 text-2xl font-semibold">{value}</div></Card>;
}

function dateOnly(value: string | Date) { return new Date(value).toLocaleDateString(); }
function dateTime(value: string | Date) { return new Date(value).toLocaleString(); }
function money(value: string | number) { return Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
