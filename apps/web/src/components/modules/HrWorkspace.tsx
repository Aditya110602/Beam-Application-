'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@orgflow/shared';
import { ArrowLeft, Building2, CalendarDays, Check, ClipboardCheck, Search, Users, X } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useMemo, useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';

type HrTab = 'overview' | 'directory' | 'org' | 'attendance' | 'leave' | 'reviews';
const EMPTY_EMPLOYEES: Employee[] = [];
interface Employee {
  id: string;
  email: string;
  fullName: string;
  department: { id: string; code: string; name: string };
  designation: { title: string; level: number };
  primaryRole: { code: string; name: string };
  profile: { employeeCode: string; phone: string | null; joiningDate: string; employmentType: string; skills: string[] } | null;
  subordinateLines: Array<{ manager: { id: string; fullName: string } }>;
}
interface AttendanceRecord {
  id: string;
  workDate: string;
  checkIn: string | null;
  checkOut: string | null;
  status: string;
  user: { id: string; fullName: string; department: { name: string }; profile: { employeeCode: string } | null };
}
interface LeaveRecord {
  id: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  createdAt: string;
  user: { id: string; fullName: string; department: { name: string }; profile: { employeeCode: string } | null };
}
interface ReviewRecord {
  id: string;
  periodStart: string;
  periodEnd: string;
  completedTaskCount: number;
  hasEnoughData: boolean;
  totalScore: number | string | null;
  onTimeScore: number | string | null;
  qualityScore: number | string | null;
  efficiencyScore: number | string | null;
  managerRatingScore: number | string | null;
  user: { id: string; fullName: string; department: { name: string }; profile: { employeeCode: string } | null };
}

const tabs: Array<{ id: HrTab; label: string; permission: string }> = [
  { id: 'overview', label: 'Overview', permission: PERMISSIONS.HR_VIEW },
  { id: 'directory', label: 'Directory', permission: PERMISSIONS.HR_VIEW },
  { id: 'org', label: 'Org chart', permission: PERMISSIONS.HR_VIEW },
  { id: 'attendance', label: 'Attendance', permission: PERMISSIONS.ATTENDANCE_VIEW },
  { id: 'leave', label: 'Leave', permission: PERMISSIONS.HR_VIEW },
  { id: 'reviews', label: 'Reviews', permission: PERMISSIONS.PERFORMANCE_VIEW },
];

const formatDate = (value: string) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const formatTime = (value: string | null) => value ? new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '—';
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

export function HrWorkspace() {
  const { user, apiFetch } = useAuth();
  const client = useQueryClient();
  const grants = user?.grants ?? {};
  const availableTabs = tabs.filter((tab) => Boolean(grants[tab.permission]));
  const [activeTab, setActiveTab] = useState<HrTab>('overview');
  const [search, setSearch] = useState('');
  const [leaveType, setLeaveType] = useState('ANNUAL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const canManageLeave = Boolean(grants[PERMISSIONS.LEAVE_MANAGE]);

  const summaryQuery = useQuery({
    queryKey: ['hr-summary'],
    queryFn: () => apiFetch<{ employeeCount: number; presentToday: number; pendingLeaveRequests: number }>('/hr/summary'),
    enabled: Boolean(user && grants[PERMISSIONS.HR_VIEW]),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr-employees'],
    queryFn: () => apiFetch<Employee[]>('/hr/employees'),
    enabled: Boolean(user && grants[PERMISSIONS.HR_VIEW]),
  });
  const attendanceQuery = useQuery({
    queryKey: ['hr-attendance'],
    queryFn: () => apiFetch<AttendanceRecord[]>('/hr/attendance?days=14'),
    enabled: Boolean(user && grants[PERMISSIONS.ATTENDANCE_VIEW]),
  });
  const leavesQuery = useQuery({
    queryKey: ['hr-leaves'],
    queryFn: () => apiFetch<LeaveRecord[]>('/hr/leaves'),
    enabled: Boolean(user && grants[PERMISSIONS.HR_VIEW]),
  });
  const reviewsQuery = useQuery({
    queryKey: ['hr-reviews'],
    queryFn: () => apiFetch<ReviewRecord[]>('/hr/reviews'),
    enabled: Boolean(user && grants[PERMISSIONS.PERFORMANCE_VIEW]),
  });

  const refreshHr = () => {
    void client.invalidateQueries({ queryKey: ['hr-summary'] });
    void client.invalidateQueries({ queryKey: ['hr-employees'] });
    void client.invalidateQueries({ queryKey: ['hr-attendance'] });
    void client.invalidateQueries({ queryKey: ['hr-leaves'] });
    void client.invalidateQueries({ queryKey: ['hr-reviews'] });
  };
  const checkIn = useMutation({
    mutationFn: () => apiFetch('/hr/attendance/check-in', { method: 'POST' }),
    onSuccess: refreshHr,
  });
  const checkOut = useMutation({
    mutationFn: () => apiFetch('/hr/attendance/check-out', { method: 'POST' }),
    onSuccess: refreshHr,
  });
  const requestLeave = useMutation({
    mutationFn: () => apiFetch('/hr/leaves', {
      method: 'POST',
      body: JSON.stringify({ leaveType, startDate, endDate, reason }),
    }),
    onSuccess: () => {
      setStartDate('');
      setEndDate('');
      setReason('');
      refreshHr();
    },
  });
  const decideLeave = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'APPROVED' | 'REJECTED' }) =>
      apiFetch(`/hr/leaves/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: refreshHr,
  });

  const employees = employeesQuery.data ?? EMPTY_EMPLOYEES;
  const visibleEmployees = useMemo(() => {
    const needle = search.toLowerCase();
    return employees.filter((employee) =>
      `${employee.fullName} ${employee.email} ${employee.department.name} ${employee.profile?.employeeCode ?? ''}`.toLowerCase().includes(needle),
    );
  }, [employees, search]);
  const attendance = attendanceQuery.data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const myToday = attendance.find((record) => record.user.id === user?.id && record.workDate.slice(0, 10) === today);
  const summary = summaryQuery.data;

  const submitLeave = (event: FormEvent) => {
    event.preventDefault();
    requestLeave.mutate();
  };

  return (
    <AppShell title="Human Resources">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/launcher" className="mb-2 inline-flex items-center gap-1 text-xs text-brand-600 hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> App Launcher
            </Link>
            <h2 className="text-2xl font-semibold tracking-tight">People &amp; workplace</h2>
            <p className="mt-1 text-sm text-slate-500">Directory, reporting lines, attendance, leave, and reviews.</p>
          </div>
          {Boolean(grants[PERMISSIONS.ATTENDANCE_VIEW]) && (
            <div className="flex gap-2">
              <button type="button" onClick={() => checkIn.mutate()} disabled={Boolean(myToday?.checkIn && !myToday.checkOut) || checkIn.isPending} className="rounded-xl bg-brand-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Check in</button>
              <button type="button" onClick={() => checkOut.mutate()} disabled={!myToday?.checkIn || Boolean(myToday.checkOut) || checkOut.isPending} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium disabled:opacity-50 dark:border-slate-700">Check out</button>
            </div>
          )}
        </div>

        {availableTabs.length === 0 ? (
          <EmptyState title="HR access is not enabled" description="Your role does not currently have HR permissions." />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Metric icon={<Users className="h-4 w-4" />} label="Active employees" value={summary?.employeeCount} loading={summaryQuery.isLoading} />
              <Metric icon={<CalendarDays className="h-4 w-4" />} label="Present today" value={summary?.presentToday} loading={summaryQuery.isLoading} />
              <Metric icon={<ClipboardCheck className="h-4 w-4" />} label="Leave requests pending" value={summary?.pendingLeaveRequests} loading={summaryQuery.isLoading} />
            </div>

            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              {availableTabs.map((tab) => (
                <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={`rounded-lg px-3 py-2 text-xs font-medium ${activeTab === tab.id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === 'overview' && <Overview employees={employees} leaves={leavesQuery.data ?? []} attendance={attendance} loading={employeesQuery.isLoading || leavesQuery.isLoading} />}
            {activeTab === 'directory' && <Directory employees={visibleEmployees} loading={employeesQuery.isLoading} error={employeesQuery.error} search={search} setSearch={setSearch} />}
            {activeTab === 'org' && <OrgChart employees={employees} loading={employeesQuery.isLoading} />}
            {activeTab === 'attendance' && (
              <AttendancePanel rows={attendance} loading={attendanceQuery.isLoading} error={attendanceQuery.error} actionError={(checkIn.error || checkOut.error) as Error | null} />
            )}
            {activeTab === 'leave' && (
              <LeavePanel
                rows={leavesQuery.data ?? []}
                loading={leavesQuery.isLoading}
                error={leavesQuery.error}
                canManage={canManageLeave}
                leaveType={leaveType}
                setLeaveType={setLeaveType}
                startDate={startDate}
                setStartDate={setStartDate}
                endDate={endDate}
                setEndDate={setEndDate}
                reason={reason}
                setReason={setReason}
                submit={submitLeave}
                submitting={requestLeave.isPending}
                mutationError={(requestLeave.error || decideLeave.error) as Error | null}
                decide={(id, status) => decideLeave.mutate({ id, status })}
                deciding={decideLeave.isPending}
              />
            )}
            {activeTab === 'reviews' && <ReviewsPanel rows={reviewsQuery.data ?? []} loading={reviewsQuery.isLoading} error={reviewsQuery.error} />}
          </>
        )}
      </div>
    </AppShell>
  );
}

function Metric({ icon, label, value, loading }: { icon: React.ReactNode; label: string; value?: number; loading?: boolean }) {
  return <Card className="flex items-center gap-3 p-4"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-700/20 dark:text-indigo-300">{icon}</span><span className="min-w-0"><span className="block text-xs text-slate-500">{label}</span>{loading ? <Skeleton className="mt-1 h-6 w-12" /> : <span className="text-lg font-semibold">{value ?? 0}</span>}</span></Card>;
}

function Overview({ employees, leaves, attendance, loading }: { employees: Employee[]; leaves: LeaveRecord[]; attendance: AttendanceRecord[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-44 w-full" />;
  const pending = leaves.filter((leave) => leave.status === 'PENDING');
  const today = new Date().toISOString().slice(0, 10);
  const checkedIn = attendance.filter((row) => row.workDate.slice(0, 10) === today && row.checkIn && !row.checkOut);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="p-5 lg:col-span-2"><h3 className="font-semibold">People at a glance</h3><p className="mt-1 text-xs text-slate-500">Team and department distribution based on your access scope.</p><div className="mt-5 grid gap-3 sm:grid-cols-2">{Array.from(new Set(employees.map((person) => person.department.name))).map((department) => <div key={department} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60"><span className="text-sm">{department}</span><span className="text-sm font-semibold">{employees.filter((person) => person.department.name === department).length}</span></div>)}</div></Card>
      <Card className="p-5"><h3 className="font-semibold">Today</h3><div className="mt-4 space-y-3 text-sm"><div className="flex justify-between"><span className="text-slate-500">Currently checked in</span><strong>{checkedIn.length}</strong></div><div className="flex justify-between"><span className="text-slate-500">Pending leave</span><strong>{pending.length}</strong></div></div><div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-700"><div className="text-xs font-medium text-slate-500">Next leave requests</div>{pending.slice(0, 3).map((leave) => <div key={leave.id} className="mt-3 flex items-start justify-between gap-2 text-xs"><span className="font-medium">{leave.user.fullName}</span><span className="text-slate-500">{formatDate(leave.startDate)}</span></div>)}{pending.length === 0 && <p className="mt-3 text-xs text-slate-500">No requests awaiting review.</p>}</div></Card>
    </div>
  );
}

function Directory({ employees, loading, error, search, setSearch }: { employees: Employee[]; loading: boolean; error: unknown; search: string; setSearch: (value: string) => void }) {
  return <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800"><div><h3 className="font-semibold">Employee directory</h3><p className="text-xs text-slate-500">Sensitive compensation and bank details are excluded.</p></div><label className="relative"><Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search people" className="rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-800" /></label></div>{loading ? <div className="space-y-3 p-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div> : error ? <div className="p-4"><ErrorState message={(error as Error).message} /></div> : employees.length === 0 ? <div className="p-4"><EmptyState title="No employees found" description="Try a different search term." /></div> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60"><tr>{['Employee','Role','Department','Reports to','Contact'].map((title) => <th key={title} className="px-4 py-3 font-medium">{title}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{employees.map((employee) => <tr key={employee.id}><td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={employee.fullName} /><div><div className="font-medium text-slate-900 dark:text-slate-100">{employee.fullName}</div><div className="text-[11px] text-slate-500">{employee.profile?.employeeCode ?? 'No employee code'}</div></div></div></td><td className="px-4 py-3">{employee.designation.title}<div className="text-[11px] text-slate-500">{employee.primaryRole.name}</div></td><td className="px-4 py-3">{employee.department.name}</td><td className="px-4 py-3">{employee.subordinateLines[0]?.manager.fullName ?? '—'}</td><td className="px-4 py-3">{employee.email}<div className="text-[11px] text-slate-500">{employee.profile?.phone ?? ''}</div></td></tr>)}</tbody></table></div>}</Card>;
}

function OrgChart({ employees, loading }: { employees: Employee[]; loading: boolean }) {
  const employeeIds = new Set(employees.map((person) => person.id));
  const byManager = new Map<string, Employee[]>();
  for (const person of employees) {
    const managerId = person.subordinateLines[0]?.manager.id;
    if (!managerId || !employeeIds.has(managerId)) continue;
    byManager.set(managerId, [...(byManager.get(managerId) ?? []), person]);
  }
  const roots = employees.filter((person) => {
    const managerId = person.subordinateLines[0]?.manager.id;
    return !managerId || !employeeIds.has(managerId);
  });
  if (loading) return <Skeleton className="h-48 w-full" />;
  if (!employees.length) return <EmptyState title="No reporting data" description="Employees in your scope will appear here." />;
  return <Card className="p-5"><div className="mb-5 flex items-center gap-2"><Building2 className="h-4 w-4 text-brand-600" /><div><h3 className="font-semibold">Reporting structure</h3><p className="text-xs text-slate-500">Active reporting lines inside your access scope.</p></div></div><div className="space-y-3">{(roots.length ? roots : employees).map((person) => <OrgNode key={person.id} person={person} byManager={byManager} path={new Set()} />)}</div></Card>;
}

function OrgNode({ person, byManager, path }: { person: Employee; byManager: Map<string, Employee[]>; path: Set<string> }) {
  if (path.has(person.id)) return null;
  const nextPath = new Set(path).add(person.id);
  const children = byManager.get(person.id) ?? [];
  return <div className="ml-0"><div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"><Avatar name={person.fullName} /><div className="min-w-0"><div className="truncate text-sm font-medium">{person.fullName}</div><div className="truncate text-xs text-slate-500">{person.designation.title} · {person.department.name}</div></div><Badge>{children.length} reports</Badge></div>{children.length > 0 && <div className="ml-5 mt-2 space-y-2 border-l border-slate-200 pl-4 dark:border-slate-700">{children.map((child) => <OrgNode key={child.id} person={child} byManager={byManager} path={nextPath} />)}</div>}</div>;
}

function AttendancePanel({ rows, loading, error, actionError }: { rows: AttendanceRecord[]; loading: boolean; error: unknown; actionError: Error | null }) {
  if (loading) return <Skeleton className="h-48 w-full" />;
  if (error) return <ErrorState message={(error as Error).message} />;
  return <Card className="overflow-hidden"><div className="border-b border-slate-200 p-4 dark:border-slate-800"><h3 className="font-semibold">Attendance</h3><p className="text-xs text-slate-500">Recent check-in records and work status, displayed in your local time.</p>{actionError && <p className="mt-2 text-xs text-red-600">{actionError.message}</p>}</div>{rows.length === 0 ? <div className="p-4"><EmptyState title="No attendance records" description="Check in to create today’s attendance record." /></div> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60"><tr>{['Employee','Date','Check in','Check out','Status'].map((title) => <th key={title} className="px-4 py-3 font-medium">{title}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((row) => <tr key={row.id}><td className="px-4 py-3"><div className="font-medium">{row.user.fullName}</div><div className="text-[11px] text-slate-500">{row.user.profile?.employeeCode ?? row.user.department.name}</div></td><td className="px-4 py-3">{formatDate(row.workDate)}</td><td className="px-4 py-3">{formatTime(row.checkIn)}</td><td className="px-4 py-3">{formatTime(row.checkOut)}</td><td className="px-4 py-3"><Badge variant={row.status === 'PRESENT' ? 'success' : 'neutral'}>{row.status.replace('_', ' ')}</Badge></td></tr>)}</tbody></table></div>}</Card>;
}

function LeavePanel({ rows, loading, error, canManage, leaveType, setLeaveType, startDate, setStartDate, endDate, setEndDate, reason, setReason, submit, submitting, mutationError, decide, deciding }: { rows: LeaveRecord[]; loading: boolean; error: unknown; canManage: boolean; leaveType: string; setLeaveType: (value: string) => void; startDate: string; setStartDate: (value: string) => void; endDate: string; setEndDate: (value: string) => void; reason: string; setReason: (value: string) => void; submit: (event: FormEvent) => void; submitting: boolean; mutationError: Error | null; decide: (id: string, status: 'APPROVED' | 'REJECTED') => void; deciding: boolean }) {
  return <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
    <Card className="p-5"><h3 className="font-semibold">Request leave</h3><p className="mt-1 text-xs text-slate-500">Submit a request for your manager to review.</p><form onSubmit={submit} className="mt-4 space-y-3"><label className="block space-y-1 text-xs font-medium"><span>Leave type</span><select value={leaveType} onChange={(event) => setLeaveType(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">{['ANNUAL','SICK','PERSONAL','UNPAID','OTHER'].map((item) => <option key={item}>{item}</option>)}</select></label><label className="block space-y-1 text-xs font-medium"><span>From</span><input required type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" /></label><label className="block space-y-1 text-xs font-medium"><span>To</span><input required type="date" min={startDate || undefined} value={endDate} onChange={(event) => setEndDate(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" /></label><label className="block space-y-1 text-xs font-medium"><span>Reason</span><textarea required minLength={5} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" /></label>{mutationError && <p className="text-xs text-red-600">{mutationError.message}</p>}<button type="submit" disabled={submitting} className="w-full rounded-lg bg-brand-600 px-4 py-2.5 text-xs font-medium text-white disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit request'}</button></form></Card>
    <Card className="overflow-hidden"><div className="border-b border-slate-200 p-4 dark:border-slate-800"><h3 className="font-semibold">Leave requests</h3><p className="text-xs text-slate-500">{canManage ? 'Review pending requests within your scope.' : 'Your requests and their approval status.'}</p></div>{loading ? <div className="space-y-3 p-4"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div> : error ? <div className="p-4"><ErrorState message={(error as Error).message} /></div> : rows.length === 0 ? <div className="p-4"><EmptyState title="No leave requests" description="Submitted requests will appear here." /></div> : <div className="divide-y divide-slate-100 dark:divide-slate-800">{rows.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{row.user.fullName}</span><Badge variant={row.status === 'APPROVED' ? 'success' : row.status === 'PENDING' ? 'warning' : 'neutral'}>{row.status}</Badge><Badge>{row.leaveType}</Badge></div><div className="mt-1 text-xs text-slate-500">{formatDate(row.startDate)} – {formatDate(row.endDate)} · {row.user.department.name}</div><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{row.reason}</p></div>{canManage && row.status === 'PENDING' && <div className="flex gap-2"><button type="button" onClick={() => decide(row.id, 'APPROVED')} disabled={deciding} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve</button><button type="button" onClick={() => decide(row.id, 'REJECTED')} disabled={deciding} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 disabled:opacity-50 dark:border-red-900 dark:text-red-300"><X className="h-3.5 w-3.5" />Reject</button></div>}</div>)}</div>}</Card>
  </div>;
}

function ReviewsPanel({ rows, loading, error }: { rows: ReviewRecord[]; loading: boolean; error: unknown }) {
  if (loading) return <div className="grid gap-3 sm:grid-cols-2">{[1, 2].map((value) => <Skeleton key={value} className="h-32 w-full" />)}</div>;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (rows.length === 0) return <EmptyState title="No reviews yet" description="Performance snapshots will appear here when review periods are scored." />;
  return <div className="grid gap-3 sm:grid-cols-2">{rows.map((row) => <Card key={row.id} className="p-5"><div className="flex items-start justify-between gap-3"><div><div className="font-semibold">{row.user.fullName}</div><div className="text-xs text-slate-500">{row.user.profile?.employeeCode ?? row.user.department.name}</div></div><Badge variant={row.hasEnoughData ? 'success' : 'warning'}>{row.hasEnoughData ? 'Review ready' : 'Building data'}</Badge></div><div className="mt-4 flex items-end justify-between"><div><div className="text-xs text-slate-500">Review period</div><div className="mt-1 text-xs font-medium">{formatDate(row.periodStart)} – {formatDate(row.periodEnd)}</div></div><div className="text-right"><div className="text-xs text-slate-500">Overall score</div><div className="text-2xl font-semibold">{row.totalScore == null ? '—' : Number(row.totalScore).toFixed(1)}</div></div></div><div className="mt-4 grid grid-cols-2 gap-2 text-xs"><Score label="On time" value={row.onTimeScore} /><Score label="Quality" value={row.qualityScore} /><Score label="Efficiency" value={row.efficiencyScore} /><Score label="Tasks completed" value={row.completedTaskCount} /></div></Card>)}</div>;
}

function Score({ label, value }: { label: string; value: number | string | null }) {
  return <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60"><span className="text-slate-500">{label}</span><span className="font-medium">{value == null ? '—' : typeof value === 'number' && value > 100 ? value : Number(value).toFixed(typeof value === 'number' && Number.isInteger(value) ? 0 : 1)}</span></div>;
}

function Avatar({ name }: { name: string }) {
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-xs font-semibold text-brand-700 dark:bg-brand-700/20 dark:text-indigo-300">{initials(name)}</span>;
}
