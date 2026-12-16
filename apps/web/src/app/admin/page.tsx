'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, SCOPES, type AccessScope } from '@orgflow/shared';
import {
  Activity,
  Building2,
  FileSearch,
  Mail,
  RefreshCw,
  Send,
  Shield,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';

type AdminTab = 'users' | 'org' | 'roles' | 'smtp' | 'audit' | 'health';

export default function AdminPage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const grants = user?.grants ?? {};

  const availableTabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }> = [
    { id: 'users', label: 'Users', icon: Users, visible: Boolean(grants[PERMISSIONS.USER_VIEW] || grants[PERMISSIONS.USER_CREATE]) },
    { id: 'org', label: 'Departments', icon: Building2, visible: Boolean(grants[PERMISSIONS.DEPT_MANAGE]) },
    { id: 'roles', label: 'Roles Matrix', icon: Shield, visible: Boolean(grants[PERMISSIONS.ROLE_MANAGE]) },
    { id: 'smtp', label: 'SMTP & Email', icon: Mail, visible: Boolean(grants[PERMISSIONS.SMTP_MANAGE]) },
    { id: 'audit', label: 'Audit Logs', icon: FileSearch, visible: Boolean(grants[PERMISSIONS.AUDIT_VIEW]) },
    { id: 'health', label: 'System Health', icon: Activity, visible: Boolean(grants[PERMISSIONS.SYSTEM_HEALTH_VIEW]) },
  ];

  const firstTab = availableTabs.find((t) => t.visible)?.id ?? 'users';
  const [activeTab, setActiveTab] = useState<AdminTab>(firstTab);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Shared Queries
  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<any[]>('/org/users'),
    enabled: Boolean(user && (grants[PERMISSIONS.USER_VIEW] || grants[PERMISSIONS.USER_CREATE])),
  });
  const deptsQuery = useQuery({
    queryKey: ['admin-depts'],
    queryFn: () => apiFetch<any[]>('/org/departments'),
    enabled: Boolean(user),
  });
  const desQuery = useQuery({
    queryKey: ['admin-designations'],
    queryFn: () => apiFetch<any[]>('/org/designations'),
    enabled: Boolean(user),
  });
  const rolesQuery = useQuery({
    queryKey: ['admin-roles'],
    queryFn: () => apiFetch<any[]>('/admin/roles'),
    enabled: Boolean(user && (grants[PERMISSIONS.USER_VIEW] || grants[PERMISSIONS.ROLE_MANAGE])),
  });

  const deactivateMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/org/users/${id}/deactivate`, { method: 'POST' }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'User deactivated and all sessions revoked immediately.' });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  // Department & Designation State
  const [newDept, setNewDept] = useState({ code: '', name: '', description: '' });
  const createDeptMut = useMutation({
    mutationFn: () => apiFetch('/org/departments', { method: 'POST', body: JSON.stringify(newDept) }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'Department created.' });
      setNewDept({ code: '', name: '', description: '' });
      queryClient.invalidateQueries({ queryKey: ['admin-depts'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const [newDes, setNewDes] = useState({ code: '', title: '', departmentId: '', level: 3 });
  const createDesMut = useMutation({
    mutationFn: () =>
      apiFetch('/org/designations', {
        method: 'POST',
        body: JSON.stringify({ ...newDes, level: Number(newDes.level) }),
      }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'Designation created.' });
      setNewDes({ code: '', title: '', departmentId: '', level: 3 });
      queryClient.invalidateQueries({ queryKey: ['admin-designations'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  // Roles Matrix State
  const permsQuery = useQuery({
    queryKey: ['admin-permissions'],
    queryFn: () => apiFetch<any[]>('/admin/permissions'),
    enabled: activeTab === 'roles' && Boolean(grants[PERMISSIONS.ROLE_MANAGE]),
  });
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [draftGrants, setDraftGrants] = useState<Record<string, AccessScope | ''>>({});

  const selectedRole = (rolesQuery.data ?? []).find((r) => r.id === selectedRoleId);
  const selectRole = (role: any) => {
    setSelectedRoleId(role.id);
    const map: Record<string, AccessScope | ''> = {};
    for (const rp of role.rolePermissions ?? []) {
      map[rp.permission.id] = rp.scope;
    }
    setDraftGrants(map);
  };

  const saveRoleMut = useMutation({
    mutationFn: () => {
      const payload = Object.entries(draftGrants)
        .filter(([, scope]) => Boolean(scope))
        .map(([permissionId, scope]) => ({ permissionId, scope: scope as AccessScope }));
      return apiFetch(`/admin/roles/${selectedRoleId}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ grants: payload }),
      });
    },
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'Role permissions updated and audited.' });
      queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  // SMTP State
  const smtpQuery = useQuery({
    queryKey: ['admin-smtp'],
    queryFn: () => apiFetch<any>('/admin/smtp'),
    enabled: activeTab === 'smtp' && Boolean(grants[PERMISSIONS.SMTP_MANAGE]),
  });
  const emailLogsQuery = useQuery({
    queryKey: ['admin-email-logs'],
    queryFn: () => apiFetch<any[]>('/admin/email-logs'),
    enabled: activeTab === 'smtp' && Boolean(grants[PERMISSIONS.SMTP_MANAGE]),
  });
  const [smtpForm, setSmtpForm] = useState({
    host: '',
    port: '1025',
    secure: false,
    username: '',
    password: '',
    fromAddress: 'OrgFlow Security <no-reply@orgflow.local>',
  });
  const [testRecipient, setTestRecipient] = useState('');

  const saveSmtpMut = useMutation({
    mutationFn: () =>
      apiFetch('/admin/smtp', {
        method: 'PUT',
        body: JSON.stringify({
          host: smtpForm.host || smtpQuery.data?.host || 'localhost',
          port: Number(smtpForm.port || smtpQuery.data?.port || 1025),
          secure: smtpForm.secure,
          username: smtpForm.username || null,
          password: smtpForm.password || null,
          fromAddress: smtpForm.fromAddress || smtpQuery.data?.fromAddress,
        }),
      }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'SMTP settings encrypted and saved.' });
      queryClient.invalidateQueries({ queryKey: ['admin-smtp'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const testSmtpMut = useMutation({
    mutationFn: () =>
      apiFetch<{ success: boolean; error?: string }>('/admin/smtp/test', {
        method: 'POST',
        body: JSON.stringify({ recipient: testRecipient }),
      }),
    onSuccess: (res) => {
      setBanner({
        type: res.success ? 'ok' : 'err',
        text: res.success
          ? `Test email sent to ${testRecipient}.`
          : `Test email failed: ${res.error}`,
      });
      queryClient.invalidateQueries({ queryKey: ['admin-email-logs'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  // Audit Logs Query
  const [auditFilter, setAuditFilter] = useState('');
  const auditQuery = useQuery({
    queryKey: ['admin-audit', auditFilter],
    queryFn: () =>
      apiFetch<any[]>(
        `/audit-logs${auditFilter ? `?action=${encodeURIComponent(auditFilter)}` : ''}`,
      ),
    enabled: activeTab === 'audit' && Boolean(grants[PERMISSIONS.AUDIT_VIEW]),
  });

  // Health & Feature Flags
  const healthQuery = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => apiFetch<any>('/admin/health'),
    enabled: activeTab === 'health' && Boolean(grants[PERMISSIONS.SYSTEM_HEALTH_VIEW]),
  });
  const flagsQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: () => apiFetch<any[]>('/admin/feature-flags'),
    enabled: activeTab === 'health',
  });
  const toggleFlagMut = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      apiFetch(`/admin/feature-flags/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['feature-flags'] }),
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  return (
    <AppShell title="Administration Console">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          {availableTabs
            .filter((t) => t.visible)
            .map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setBanner(null);
                    setActiveTab(tab.id);
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
        </div>

        {banner && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              banner.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
            }`}
          >
            {banner.text}
          </div>
        )}

        {/* USERS TAB */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            <Card className="p-6">
              <h2 className="text-sm font-semibold mb-4">Scoped Users Directory</h2>
              {usersQuery.isLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : usersQuery.error ? (
                <ErrorState message={(usersQuery.error as Error).message} onRetry={() => usersQuery.refetch()} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2 pr-4">Employee</th>
                        <th className="py-2 pr-4">Department</th>
                        <th className="py-2 pr-4">Role</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(usersQuery.data ?? []).map((u) => (
                        <tr key={u.id}>
                          <td className="py-2.5 pr-4">
                            <div className="font-medium">{u.fullName}</div>
                            <div className="text-[11px] text-slate-500">{u.email}</div>
                          </td>
                          <td className="py-2.5 pr-4">{u.department?.name}</td>
                          <td className="py-2.5 pr-4">{u.primaryRole?.code}</td>
                          <td className="py-2.5 pr-4">
                            <Badge
                              variant={
                                u.status === 'ACTIVE'
                                  ? 'success'
                                  : u.status === 'PENDING_ACTIVATION'
                                    ? 'warning'
                                    : 'danger'
                              }
                            >
                              {u.status}
                            </Badge>
                          </td>
                          <td className="py-2.5 text-right space-x-2">
                            {u.status !== 'DEACTIVATED' &&
                              u.id !== user?.id &&
                              grants[PERMISSIONS.USER_DEACTIVATE] && (
                                <button
                                  type="button"
                                  onClick={() => deactivateMut.mutate(u.id)}
                                  className="rounded-lg border border-red-200 px-2 py-1 text-[11px] text-red-600 hover:bg-red-50 dark:border-red-900"
                                >
                                  Deactivate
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
          </div>
        )}

        {/* DEPARTMENTS & DESIGNATIONS TAB */}
        {activeTab === 'org' && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card className="p-6 space-y-4">
              <h2 className="text-sm font-semibold">Add Department</h2>
              <div className="space-y-2">
                <input
                  placeholder="Code (e.g. ENG_LAB)"
                  value={newDept.code}
                  onChange={(e) => setNewDept((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  placeholder="Department Name"
                  value={newDept.name}
                  onChange={(e) => setNewDept((s) => ({ ...s, name: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => createDeptMut.mutate()}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white"
                >
                  Create Department
                </button>
              </div>
              <div className="pt-2 space-y-1 text-xs">
                {(deptsQuery.data ?? []).map((d) => (
                  <div key={d.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span>{d.name}</span>
                    <Badge>{d.code}</Badge>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-4">
              <h2 className="text-sm font-semibold">Add Designation</h2>
              <div className="space-y-2">
                <input
                  placeholder="Code (e.g. DES_QA_LEAD)"
                  value={newDes.code}
                  onChange={(e) => setNewDes((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  placeholder="Job Title"
                  value={newDes.title}
                  onChange={(e) => setNewDes((s) => ({ ...s, title: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <select
                  value={newDes.departmentId}
                  onChange={(e) => setNewDes((s) => ({ ...s, departmentId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">Select department...</option>
                  {(deptsQuery.data ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => createDesMut.mutate()}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white"
                >
                  Create Designation
                </button>
              </div>
              <div className="pt-2 space-y-1 text-xs max-h-60 overflow-y-auto">
                {(desQuery.data ?? []).map((d) => (
                  <div key={d.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span>{d.title}</span>
                    <span className="text-slate-400">Lvl {d.level}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {/* ROLES MATRIX TAB */}
        {activeTab === 'roles' && (
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Roles &amp; Permissions Matrix</h2>
                <p className="text-xs text-slate-500">
                  Select a role to inspect or update permission × scope grants.
                </p>
              </div>
              {selectedRole && (
                <button
                  type="button"
                  onClick={() => saveRoleMut.mutate()}
                  disabled={saveRoleMut.isPending}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white hover:bg-brand-700"
                >
                  Save {selectedRole.code} Grants
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {(rolesQuery.data ?? []).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectRole(r)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border ${
                    selectedRoleId === r.id
                      ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {r.code}
                </button>
              ))}
            </div>

            {selectedRole ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-2">
                {(permsQuery.data ?? []).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <span className="font-mono text-[11px] truncate">{p.key}</span>
                    <select
                      value={draftGrants[p.id] ?? ''}
                      onChange={(e) =>
                        setDraftGrants((prev) => ({
                          ...prev,
                          [p.id]: e.target.value as AccessScope | '',
                        }))
                      }
                      className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="">Denied</option>
                      {SCOPES.map((sc) => (
                        <option key={sc} value={sc}>
                          {sc}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="Select a role above"
                description="Choose a role chip to configure its permission scopes."
              />
            )}
          </Card>
        )}

        {/* SMTP & EMAIL LOGS TAB */}
        {activeTab === 'smtp' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <Card className="p-6 space-y-3">
                <h2 className="text-sm font-semibold">SMTP Configuration</h2>
                <p className="text-xs text-slate-500">
                  Active source: <Badge>{smtpQuery.data?.source ?? 'environment'}</Badge> (
                  {smtpQuery.data?.host}:{smtpQuery.data?.port})
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder={smtpQuery.data?.host ?? 'SMTP Host'}
                    value={smtpForm.host}
                    onChange={(e) => setSmtpForm((s) => ({ ...s, host: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    placeholder={String(smtpQuery.data?.port ?? 1025)}
                    value={smtpForm.port}
                    onChange={(e) => setSmtpForm((s) => ({ ...s, port: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    placeholder="Username (optional)"
                    value={smtpForm.username}
                    onChange={(e) => setSmtpForm((s) => ({ ...s, username: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="password"
                    placeholder="Password (encrypted at rest)"
                    value={smtpForm.password}
                    onChange={(e) => setSmtpForm((s) => ({ ...s, password: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <input
                  placeholder="From address"
                  value={smtpForm.fromAddress}
                  onChange={(e) => setSmtpForm((s) => ({ ...s, fromAddress: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={smtpForm.secure}
                    onChange={(e) => setSmtpForm((s) => ({ ...s, secure: e.target.checked }))}
                  />
                  Use implicit TLS (port 465)
                </label>
                <button
                  type="button"
                  onClick={() => saveSmtpMut.mutate()}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white"
                >
                  Save SMTP Settings
                </button>
              </Card>

              <Card className="p-6 space-y-3">
                <h2 className="text-sm font-semibold">Send Test Email</h2>
                <p className="text-xs text-slate-500">
                  Verifies live SMTP connectivity and records the delivery outcome in email_log.
                </p>
                <input
                  type="email"
                  placeholder="recipient@example.com"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => testSmtpMut.mutate()}
                  disabled={testSmtpMut.isPending || !testRecipient}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {testSmtpMut.isPending ? 'Sending...' : 'Send Test Email'}
                </button>
              </Card>
            </div>

            <Card className="p-6">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold">Email Delivery Log</h2>
                <button
                  type="button"
                  onClick={() => emailLogsQuery.refetch()}
                  className="inline-flex items-center gap-1 text-xs text-brand-600"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-4">Recipient</th>
                      <th className="py-2 pr-4">Template</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Attempts</th>
                      <th className="py-2">Created (UTC)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(emailLogsQuery.data ?? []).map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-4">{log.recipient}</td>
                        <td className="py-2 pr-4 font-mono text-[11px]">{log.template}</td>
                        <td className="py-2 pr-4">
                          <Badge
                            variant={
                              log.status === 'SENT'
                                ? 'success'
                                : log.status === 'FAILED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {log.status}
                          </Badge>
                        </td>
                        <td className="py-2 pr-4">{log.attempts}</td>
                        <td className="py-2 text-slate-500">
                          {new Date(log.createdAt).toISOString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* AUDIT LOGS TAB */}
        {activeTab === 'audit' && (
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Append-Only Audit Log</h2>
              <input
                placeholder="Filter by action (e.g. USER_CREATED)"
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs w-64 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            {auditQuery.isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <tr>
                      <th className="py-2 pr-4">Timestamp (UTC)</th>
                      <th className="py-2 pr-4">Action</th>
                      <th className="py-2 pr-4">Actor</th>
                      <th className="py-2">Resource</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(auditQuery.data ?? []).map((a) => (
                      <tr key={a.id}>
                        <td className="py-2 pr-4 text-slate-500 whitespace-nowrap">
                          {new Date(a.createdAt).toISOString()}
                        </td>
                        <td className="py-2 pr-4 font-mono text-[11px]">{a.action}</td>
                        <td className="py-2 pr-4">{a.actor?.email ?? 'System'}</td>
                        <td className="py-2">{a.resourceType}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {/* SYSTEM HEALTH & FEATURE FLAGS TAB */}
        {activeTab === 'health' && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card className="p-6 space-y-3">
              <h2 className="text-sm font-semibold">Infrastructure Health</h2>
              {healthQuery.data ? (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span>PostgreSQL</span>
                    <Badge variant={healthQuery.data.services.database === 'up' ? 'success' : 'danger'}>
                      {healthQuery.data.services.database}
                    </Badge>
                  </div>
                  <div className="flex justify-between">
                    <span>Redis / BullMQ</span>
                    <Badge variant={healthQuery.data.services.redis === 'up' ? 'success' : 'danger'}>
                      {healthQuery.data.services.redis}
                    </Badge>
                  </div>
                  <div className="flex justify-between">
                    <span>Active Users / Pending</span>
                    <span>
                      {healthQuery.data.metrics.activeUsers} / {healthQuery.data.metrics.pendingUsers}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Active Sessions</span>
                    <span>{healthQuery.data.metrics.activeSessions}</span>
                  </div>
                </div>
              ) : (
                <Skeleton className="h-24 w-full" />
              )}
            </Card>

            <Card className="p-6 space-y-3">
              <h2 className="text-sm font-semibold">Module Feature Flags</h2>
              <div className="space-y-2">
                {(flagsQuery.data ?? []).map((flag) => (
                  <div
                    key={flag.key}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                  >
                    <div>
                      <div className="font-mono font-medium">{flag.key}</div>
                      <div className="text-[11px] text-slate-500">{flag.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        toggleFlagMut.mutate({ key: flag.key, enabled: !flag.enabled })
                      }
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                        flag.enabled
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {flag.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
