'use client';

import { useQuery } from '@tanstack/react-query';
import { BEAMOPTICS_COMPANY_PROFILE } from '@orgflow/shared';
import { ArrowRight, ExternalLink, Lock, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { AppShell, ModuleIcon } from '@/components/shell/AppShell';
import { Badge, Card, EmptyState, MetricTooltip } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth-context';
import { getOdooUrl } from '@/lib/odoo';

export default function LauncherPage() {
  const { user, apiFetch, getVisibleModules } = useAuth();
  const { data: featureFlags } = useQuery({
    queryKey: ['feature-flags'],
    queryFn: () => apiFetch<Array<{ key: string; enabled: boolean }>>('/admin/feature-flags'),
    enabled: Boolean(user),
  });

  const modules = getVisibleModules(featureFlags);
  const isCeo = user?.primaryRoleCode === 'CEO';
  const odooUrl = getOdooUrl();
  const firstName = user?.fullName.split(' ')[0] ?? 'there';

  return (
    <AppShell title="App Launcher">
      <div className="mx-auto max-w-7xl space-y-8">
        <section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 px-6 py-8 text-white shadow-xl sm:px-9 sm:py-10">
          <div className="absolute -right-20 -top-28 -z-10 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="absolute -bottom-40 right-1/3 -z-10 h-72 w-72 rounded-full bg-sky-400/10 blur-3xl" />
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-indigo-100">
                <Sparkles className="h-3.5 w-3.5" /> {BEAMOPTICS_COMPANY_PROFILE.legalName} · {BEAMOPTICS_COMPANY_PROFILE.certification}
              </div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                Welcome back, {firstName}
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
                {isCeo
                  ? 'Bhosari, Pune (HQ & Mfg) · CBD Belapur, Navi Mumbai (Technical Center) · CIN ' + BEAMOPTICS_COMPANY_PROFILE.cin
                  : 'Your role-approved BeamOptics workspaces are ready. Choose a workspace below to continue your work.'}
              </p>
              {isCeo && (
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    href="/modules/ceo-dashboard"
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-indigo-50"
                  >
                    Executive dashboard <ArrowRight className="h-4 w-4" />
                  </Link>
                  {odooUrl && (
                    <a
                      href={odooUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
                    >
                      Open Odoo ERP <ExternalLink className="h-4 w-4" />
                    </a>
                  )}
                </div>
              )}
            </div>
            <div className="grid min-w-full grid-cols-2 gap-3 sm:min-w-72 lg:min-w-80">
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
                <div className="text-2xl font-semibold">{modules.length}</div>
                <div className="mt-1 text-xs text-slate-300">Available workspaces</div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
                <div className="truncate text-lg font-semibold">{user?.primaryRoleCode}</div>
                <div className="mt-1 text-xs text-slate-300">Active role</div>
              </div>
            </div>
          </div>
        </section>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Workspace Modules</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Showing only modules permitted for your role and active feature flags.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Lock className="h-3.5 w-3.5 text-brand-600" />
            <MetricTooltip
              label={`${Object.keys(user?.grants ?? {}).length} Active Grants`}
              tip="Permissions combine Role × Scope × Department Boundary enforced server-side."
            />
          </div>
        </div>

        {modules.length === 0 ? (
          <EmptyState
            title="No modules available"
            description="Your role currently has no enabled modules. Contact your administrator."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {modules.map((mod) => (
              <Link key={mod.id} href={mod.href} prefetch={false} className="group block">
                <Card className="h-full p-5 transition duration-150 hover:border-brand-500/60 hover:shadow-md">
                  <div className="flex items-start justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-700/20 dark:text-indigo-300">
                      <ModuleIcon name={mod.iconName} className="h-5 w-5" />
                    </div>
                    <Badge variant={mod.phaseLabel === 'Active' ? 'success' : 'neutral'}>
                      {mod.phaseLabel}
                    </Badge>
                  </div>

                  <h3 className="mt-4 text-base font-semibold text-slate-900 group-hover:text-brand-600 dark:text-slate-100">
                    {mod.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {mod.description}
                  </p>

                  <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-indigo-400">
                    <span>Open workspace</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
