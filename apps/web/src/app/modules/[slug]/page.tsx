'use client';

import { LAUNCHER_MODULES } from '@orgflow/shared';
import { ArrowLeft, CalendarClock } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { HrWorkspace } from '@/components/modules/HrWorkspace';
import { OperationalWorkspace } from '@/components/modules/OperationalWorkspace';
import { TasksWorkspace } from '@/components/modules/TasksWorkspace';
import { AppShell, ModuleIcon } from '@/components/shell/AppShell';
import { Badge, Card } from '@/components/ui/primitives';

const operationalSlugs = ['ceo-dashboard', 'rnd', 'production', 'quality', 'operations', 'accounts'] as const;

export default function ModulePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  if (slug === 'tasks') return <TasksWorkspace />;
  if (slug === 'hr') return <HrWorkspace />;
  if (operationalSlugs.includes(slug as (typeof operationalSlugs)[number])) {
    return <OperationalWorkspace slug={slug as (typeof operationalSlugs)[number]} />;
  }

  const mod = LAUNCHER_MODULES.find((item) => item.id === slug);
  return (
    <AppShell title={mod?.title ?? 'Module'}>
      <div className="mx-auto max-w-3xl">
        <Card className="space-y-4 p-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-700/20"><ModuleIcon name={mod?.iconName ?? 'Grid'} className="h-5 w-5" /></div>
              <div><h2 className="text-lg font-semibold">{mod?.title ?? 'Workspace Module'}</h2><p className="text-xs text-slate-500">This module is not available at this address.</p></div>
            </div>
            <Badge variant="neutral">Unavailable</Badge>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300"><CalendarClock className="h-4 w-4 shrink-0 text-brand-600" /><span>Check the module link or ask an administrator to review your role access.</span></div>
          <Link href="/launcher" className="inline-flex items-center gap-2 text-xs font-medium text-brand-600 hover:underline"><ArrowLeft className="h-3.5 w-3.5" />Back to App Launcher</Link>
        </Card>
      </div>
    </AppShell>
  );
}
