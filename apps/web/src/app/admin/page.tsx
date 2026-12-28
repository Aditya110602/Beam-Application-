'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, SCOPES, type AccessScope } from '@orgflow/shared';
import {
  Activity,
  Building2,
  FileSearch,
  Link2,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { AppShell } from '@/components/shell/AppShell';
import { Badge, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui/primitives';
import type {
  AdminUserSummary,
  AuditLogSummary,
  DepartmentSummary,
  DesignationSummary,
  EmailLogSummary,
  FeatureFlagSummary,
  OdooStatusSummary,
  PermissionSummary,
  RoleSummary,
  SmtpSettingsSummary,
  SystemHealthSummary,
} from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';

type AdminTab = 'users' | 'org' | 'roles' | 'smtp' | 'integrations' | 'audit' | 'health';

const SMTP_PRESETS = {
  custom: { host: '', port: '587', secure: false },
  gmail: { host: 'smtp.gmail.com', port: '465', secure: true },
  outlook: { host: 'smtp-mail.outlook.com', port: '587', secure: false },
  microsoft365: { host: 'smtp.office365.com', port: '587', secure: false },
} as const;

function makeOrgCode(value: string) {
  const code = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return code.length >= 2 ? code : 'TEAM';
}

export default function AdminPage() {
  const { user, apiFetch } = useAuth();
  const queryClient = useQueryClient();
  const grants = user?.grants ?? {};

  const availableTabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }> = [
    { id: 'users', label: 'Users', icon: Users, visible: Boolean(grants[PERMISSIONS.USER_VIEW] || grants[PERMISSIONS.USER_CREATE]) },
    { id: 'org', label: 'Departments', icon: Building2, visible: Boolean(grants[PERMISSIONS.DEPT_MANAGE]) },
    { id: 'roles', label: 'Roles Matrix', icon: Shield, visible: Boolean(grants[PERMISSIONS.ROLE_MANAGE]) },
    { id: 'smtp', label: 'SMTP & Email', icon: Mail, visible: Boolean(grants[PERMISSIONS.SMTP_MANAGE]) },
    { id: 'integrations', label: 'Integrations', icon: Link2, visible: Boolean(grants[PERMISSIONS.SYSTEM_HEALTH_VIEW]) },
    { id: 'audit', label: 'Audit Logs', icon: FileSearch, visible: Boolean(grants[PERMISSIONS.AUDIT_VIEW]) },
    { id: 'health', label: 'System Health', icon: Activity, visible: Boolean(grants[PERMISSIONS.SYSTEM_HEALTH_VIEW]) },
  ];

  const firstTab = availableTabs.find((t) => t.visible)?.id ?? 'users';
  const [activeTab, setActiveTab] = useState<AdminTab>(firstTab);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Shared Queries
  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<AdminUserSummary[]>('/org/users'),
    enabled: Boolean(user && activeTab === 'users' && grants[PERMISSIONS.USER_VIEW]),
  });
  const deptsQuery = useQuery({
    queryKey: ['admin-depts'],
    queryFn: () => apiFetch<DepartmentSummary[]>('/org/departments'),
    enabled: Boolean(user && (activeTab === 'org' || showInviteForm)),
  });
  const desQuery = useQuery({
    queryKey: ['admin-designations'],
    queryFn: () => apiFetch<DesignationSummary[]>('/org/designations'),
    enabled: Boolean(user && (activeTab === 'org' || showInviteForm)),
  });
  const rolesQuery = useQuery({
    queryKey: ['admin-roles'],
    queryFn: () => apiFetch<RoleSummary[]>('/admin/roles'),
    enabled: Boolean(user && activeTab === 'roles' && grants[PERMISSIONS.ROLE_MANAGE]),
  });
  const assignableRolesQuery = useQuery({
    queryKey: ['assignable-user-roles'],
    queryFn: () => apiFetch<RoleSummary[]>('/users/roles'),
    enabled: Boolean(user && showInviteForm && grants[PERMISSIONS.USER_CREATE]),
  });

  const deactivateMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/org/users/${id}/deactivate`, { method: 'POST' }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'User deactivated and all sessions revoked immediately.' });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const [newUser, setNewUser] = useState({
    fullName: '',
    email: '',
    departmentId: '',
    designationId: '',
    primaryRoleId: '',
  });
  const inviteUserMut = useMutation({
    mutationFn: () =>
      apiFetch<{ user: { email: string }; emailQueued: boolean }>('/users', {
        method: 'POST',
        body: JSON.stringify(newUser),
      }),
    onSuccess: (result) => {
      setBanner({
        type: result.emailQueued ? 'ok' : 'err',
        text: result.emailQueued
          ? `Invitation sent to ${result.user.email}.`
          : `Employee added, but the invitation email could not be queued for ${result.user.email}.`,
      });
      setNewUser({ fullName: '', email: '', departmentId: '', designationId: '', primaryRoleId: '' });
      setShowInviteForm(false);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  // Department & Designation State
  const [newDept, setNewDept] = useState({ name: '', description: '' });
  const createDeptMut = useMutation({
    mutationFn: () =>
      apiFetch('/org/departments', {
        method: 'POST',
        body: JSON.stringify({ ...newDept, code: makeOrgCode(newDept.name) }),
      }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'Department created.' });
      setNewDept({ name: '', description: '' });
      queryClient.invalidateQueries({ queryKey: ['admin-depts'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  const [newDes, setNewDes] = useState({ title: '', departmentId: '', level: 3 });
  const createDesMut = useMutation({
    mutationFn: () => {
      const department = (deptsQuery.data ?? []).find((item) => item.id === newDes.departmentId);
      const departmentCode = makeOrgCode(department?.code ?? 'TEAM').slice(0, 13);
      const titleCode = makeOrgCode(newDes.title).slice(0, 14);
      return apiFetch('/org/designations', {
        method: 'POST',
        body: JSON.stringify({
          ...newDes,
          code: `DES_${departmentCode}_${titleCode}`.slice(0, 32),
          level: Number(newDes.level),
        }),
      });
    },
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'Designation created.' });
      setNewDes({ title: '', departmentId: '', level: 3 });
      queryClient.invalidateQueries({ queryKey: ['admin-designations'] });
    },
    onError: (e: Error) => setBanner({ type: 'err', text: e.message }),
  });

  // Roles Matrix State
  const permsQuery = useQuery({
    queryKey: ['admin-permissions'],
    queryFn: () => apiFetch<PermissionSummary[]>('/admin/permissions'),
    enabled: activeTab === 'roles' && Boolean(grants[PERMISSIONS.ROLE_MANAGE]),
  });
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [draftGrants, setDraftGrants] = useState<Record<string, AccessScope | ''>>({});

  const selectedRole = (rolesQuery.data ?? []).find((r) => r.id === selectedRoleId);
  const selectRole = (role: RoleSummary) => {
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
    queryFn: () => apiFetch<SmtpSettingsSummary>('/admin/smtp'),
    enabled: activeTab === 'smtp' && Boolean(grants[PERMISSIONS.SMTP_MANAGE]),
  });
  const emailLogsQuery = useQuery({
    queryKey: ['admin-email-logs'],
    queryFn: () => apiFetch<EmailLogSummary[]>('/admin/email-logs'),
    enabled: activeTab === 'smtp' && Boolean(grants[PERMISSIONS.SMTP_MANAGE]),
  });
  const [smtpDraft, setSmtpDraft] = useState<Partial<{
    provider: keyof typeof SMTP_PRESETS;
    host: string;
    port: string;
    secure: boolean;
    username: string;
    password: string;
    fromAddress: string;
  }>>({});
  const smtpForm = {
    provider: smtpDraft.provider ?? (smtpQuery.data?.provider as keyof typeof SMTP_PRESETS | undefined) ?? 'custom',
    host: smtpDraft.host ?? smtpQuery.data?.host ?? '',
    port: smtpDraft.port ?? String(smtpQuery.data?.port ?? 587),
    secure: smtpDraft.secure ?? smtpQuery.data?.secure ?? false,
    username: smtpDraft.username ?? smtpQuery.data?.username ?? '',
    password: smtpDraft.password ?? '',
    fromAddress: smtpDraft.fromAddress ?? smtpQuery.data?.fromAddress ?? '',
  };
  const [testRecipient, setTestRecipient] = useState('');

  const saveSmtpMut = useMutation({
    mutationFn: () =>
      apiFetch('/admin/smtp', {
        method: 'PUT',
        body: JSON.stringify({
          host: smtpForm.host || 'localhost',
          port: Number(smtpForm.port || 1025),
          secure: smtpForm.secure,
          username: smtpForm.username || null,
          password: smtpForm.password || null,
          fromAddress: smtpForm.fromAddress || 'OrgFlow Security <no-reply@orgflow.local>',
        }),
      }),
    onSuccess: () => {
      setBanner({ type: 'ok', text: 'SMTP settings encrypted and saved.' });
      setSmtpDraft({});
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
      apiFetch<AuditLogSummary[]>(
        `/audit-logs${auditFilter ? `?action=${encodeURIComponent(auditFilter)}` : ''}`,
      ),
    enabled: activeTab === 'audit' && Boolean(grants[PERMISSIONS.AUDIT_VIEW]),
  });

  // Health & Feature Flags
  const healthQuery = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => apiFetch<SystemHealthSummary>('/admin/health'),
    enabled: activeTab === 'health' && Boolean(grants[PERMISSIONS.SYSTEM_HEALTH_VIEW]),
  });
  const flagsQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: () => apiFetch<FeatureFlagSummary[]>('/admin/feature-flags'),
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
  const odooStatusQuery = useQuery({
    queryKey: ['admin-odoo-integration'],
    queryFn: () => apiFetch<OdooStatusSummary>('/admin/integrations/odoo'),
    enabled: activeTab === 'integrations' && Boolean(grants[PERMISSIONS.SYSTEM_HEALTH_VIEW]),
  });
  const odooTestMut = useMutation({
    mutationFn: () => apiFetch<OdooStatusSummary & { authenticated: boolean }>('/admin/integrations/odoo/test', { method: 'POST' }),
    onSuccess: (result) => {
      setBanner({
        type: result.authenticated ? 'ok' : 'err',
        text: result.message ?? (result.authenticated ? 'Connection confirmed.' : 'Connection failed.'),
      });
      queryClient.invalidateQueries({ queryKey: ['admin-odoo-integration'] });
    },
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
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">People</h2>
                  <p className="mt-1 text-xs text-slate-500">Invite a teammate and assign their team and access.</p>
                </div>
                {grants[PERMISSIONS.USER_CREATE] && (
                  <button
                    type="button"
                    onClick={() => setShowInviteForm((open) => !open)}
                    className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {showInviteForm ? 'Close' : 'Invite person'}
                  </button>
                )}
              </div>
              {showInviteForm && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    inviteUserMut.mutate();
                  }}
                  className="mb-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/50"
                >
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold">Invite a teammate</h3>
                    <p className="mt-1 text-xs text-slate-500">They’ll get a secure email link to activate their account.</p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="space-y-1 text-xs font-medium">
                      <span>Full name</span>
                      <input
                        required
                        minLength={2}
                        value={newUser.fullName}
                        onChange={(event) => setNewUser((current) => ({ ...current, fullName: event.target.value }))}
                        placeholder="Full name"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium">
                      <span>Work email</span>
                      <input
                        required
                        type="email"
                        value={newUser.email}
                        onChange={(event) => setNewUser((current) => ({ ...current, email: event.target.value }))}
                        placeholder="name@company.com"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                    </label>
                    <label className="space-y-1 text-xs font-medium">
                      <span>Department</span>
                      <select
                        required
                        value={newUser.departmentId}
                        onChange={(event) => setNewUser((current) => ({
                          ...current,
                          departmentId: event.target.value,
                          designationId: '',
                        }))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="">Choose department</option>
                        {(deptsQuery.data ?? []).map((department) => (
                          <option key={department.id} value={department.id}>{department.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-medium">
                      <span>Job title</span>
                      <select
                        required
                        value={newUser.designationId}
                        onChange={(event) => setNewUser((current) => ({ ...current, designationId: event.target.value }))}
                        disabled={!newUser.departmentId}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="">Choose job title</option>
                        {(desQuery.data ?? [])
                          .filter((designation) => designation.departmentId === newUser.departmentId)
                          .map((designation) => (
                            <option key={designation.id} value={designation.id}>{designation.title}</option>
                          ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-medium">
                      <span>Access role</span>
                      <select
                        required
                        value={newUser.primaryRoleId}
                        onChange={(event) => setNewUser((current) => ({ ...current, primaryRoleId: event.target.value }))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="">Choose access role</option>
                        {(assignableRolesQuery.data ?? []).map((role) => (
                          <option key={role.id} value={role.id}>{role.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {(deptsQuery.data ?? []).length === 0 ||
                  (newUser.departmentId &&
                    !(desQuery.data ?? []).some((designation) => designation.departmentId === newUser.departmentId)) ? (
                    <p className="mt-3 text-xs text-slate-500">
                      {grants[PERMISSIONS.DEPT_MANAGE]
                        ? 'Add a department and job title in Departments before inviting someone.'
                        : 'Ask an administrator to add a department and job title before inviting someone.'}
                    </p>
                  ) : null}
                  <div className="mt-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={inviteUserMut.isPending || !newUser.departmentId || !newUser.designationId || !newUser.primaryRoleId}
                      className="rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {inviteUserMut.isPending ? 'Sending invite…' : 'Send invitation'}
                    </button>
                  </div>
                </form>
              )}
              {!grants[PERMISSIONS.USER_VIEW] ? null : usersQuery.isLoading ? (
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
              <div>
                <h2 className="text-sm font-semibold">Departments</h2>
                <p className="mt-1 text-xs text-slate-500">Create a team with its name. Its internal code is generated automatically.</p>
              </div>
              <div className="space-y-2">
                <input
                  aria-label="Department name"
                  placeholder="Department Name"
                  value={newDept.name}
                  onChange={(e) => setNewDept((s) => ({ ...s, name: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={() => createDeptMut.mutate()}
                  disabled={createDeptMut.isPending || newDept.name.trim().length < 2}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white"
                >
                  {createDeptMut.isPending ? 'Adding…' : 'Add department'}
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
              <div>
                <h2 className="text-sm font-semibold">Job titles</h2>
                <p className="mt-1 text-xs text-slate-500">Choose the team and enter a title. Its internal code is generated automatically.</p>
              </div>
              <div className="space-y-2">
                <input
                  aria-label="Job title"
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
                  disabled={createDesMut.isPending || newDes.title.trim().length < 2 || !newDes.departmentId}
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {createDesMut.isPending ? 'Adding…' : 'Add job title'}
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
                  Active source: <Badge>{smtpQuery.data?.source ?? 'environment'}</Badge> ·{' '}
                  {smtpQuery.data?.authMode ?? 'password'} auth (
                  {smtpQuery.data?.host}:{smtpQuery.data?.port})
                </p>
                <label className="block space-y-1 text-xs">
                  <span>Provider preset</span>
                  <select
                    value={smtpForm.provider}
                    onChange={(e) => {
                      const provider = e.target.value as keyof typeof SMTP_PRESETS;
                      const preset = SMTP_PRESETS[provider];
                      setSmtpDraft((current) => ({
                        ...current,
                        provider,
                        host: preset.host || smtpForm.host,
                        port: preset.port,
                        secure: preset.secure,
                      }));
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="gmail">Gmail</option>
                    <option value="outlook">Outlook.com</option>
                    <option value="microsoft365">Microsoft 365 / Exchange Online</option>
                    <option value="custom">Custom SMTP</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder={smtpQuery.data?.host ?? 'SMTP Host'}
                    value={smtpForm.host}
                    onChange={(e) => setSmtpDraft((s) => ({ ...s, host: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    placeholder={String(smtpQuery.data?.port ?? 1025)}
                    value={smtpForm.port}
                    onChange={(e) => setSmtpDraft((s) => ({ ...s, port: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    placeholder="Username (optional)"
                    value={smtpForm.username}
                    onChange={(e) => setSmtpDraft((s) => ({ ...s, username: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <input
                    type="password"
                    placeholder="App password / SMTP password"
                    value={smtpForm.password}
                    onChange={(e) => setSmtpDraft((s) => ({ ...s, password: e.target.value }))}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <input
                  placeholder="From address"
                  value={smtpForm.fromAddress}
                  onChange={(e) => setSmtpDraft((s) => ({ ...s, fromAddress: e.target.value }))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={smtpForm.secure}
                    onChange={(e) => setSmtpDraft((s) => ({ ...s, secure: e.target.checked }))}
                  />
                  Use implicit TLS (port 465)
                </label>
                <p className="text-[11px] leading-5 text-slate-500">
                  Gmail needs an App Password when using password auth. Microsoft 365 can use OAuth2;
                  configure its Entra client and refresh token in the API environment settings.
                  Passwords saved here are encrypted at rest.
                </p>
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

        {/* ODOO INTEGRATION TAB */}
        {activeTab === 'integrations' && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold">Odoo Connection</h2>
                <Badge variant={odooStatusQuery.data?.configured ? 'success' : 'warning'}>
                  {odooStatusQuery.data?.configured ? 'Configured' : 'Needs setup'}
                </Badge>
              </div>
              {odooStatusQuery.isLoading ? (
                <Skeleton className="h-28 w-full" />
              ) : odooStatusQuery.error ? (
                <ErrorState
                  message={(odooStatusQuery.error as Error).message}
                  onRetry={() => odooStatusQuery.refetch()}
                />
              ) : (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Instance</span>
                    <span className="break-all text-right">{odooStatusQuery.data?.baseUrl ?? 'Not set'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Database configured</span>
                    <span>{odooStatusQuery.data?.databaseConfigured ? 'Yes' : 'No'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">API key configured</span>
                    <span>{odooStatusQuery.data?.apiKeyConfigured ? 'Yes' : 'No'}</span>
                  </div>
                  {odooStatusQuery.data?.version && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Odoo version</span>
                      <span>{odooStatusQuery.data.version}</span>
                    </div>
                  )}
                  {odooStatusQuery.data?.message && (
                    <p className="rounded-xl bg-slate-50 p-3 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {odooStatusQuery.data.message}
                    </p>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => odooTestMut.mutate()}
                disabled={odooTestMut.isPending || !odooStatusQuery.data?.configured}
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
              >
                {odooTestMut.isPending ? 'Checking Odoo...' : 'Test Odoo Connection'}
              </button>
            </Card>

            <Card className="p-6 space-y-3">
              <h2 className="text-sm font-semibold">Configure the Odoo Adapter</h2>
              <p className="text-xs leading-5 text-slate-500">
                Set the Odoo instance and API credentials in <code>apps/api/.env</code>. The API key
                stays on the server and is never sent to the browser.
              </p>
              <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 text-[11px] leading-5 text-slate-100">
{`ODOO_BASE_URL=https://your-instance.odoo.com
ODOO_DATABASE=your_database
ODOO_USERNAME=integration-bot@your-company.com
ODOO_API_KEY=your-dedicated-api-key
ODOO_API_MODE=auto
ODOO_COMPANY_ID=1`}
              </pre>
              <p className="text-[11px] leading-5 text-slate-500">
                Use a dedicated Odoo integration user with only the model permissions the adapter
                needs. The connection check verifies reachability and authentication; business data
                sync needs an agreed field and ownership map before it is enabled.
              </p>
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
