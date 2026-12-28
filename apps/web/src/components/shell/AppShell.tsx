'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Command,
  Cpu,
  Factory,
  Grid,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { Badge, Skeleton } from '@/components/ui/primitives';
import { AiAssistantWidget } from './AiAssistantWidget';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  CheckSquare,
  Cpu,
  Factory,
  ShieldCheck,
  Truck,
  Users,
  Landmark,
  Settings2,
};
const TOUR_CHANGE_EVENT = 'orgflow-tour-change';

function subscribeToTourChanges(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(TOUR_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(TOUR_CHANGE_EVENT, onChange);
  };
}

export function ModuleIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICON_MAP[name] ?? Grid;
  return <Icon className={className} />;
}

export function AppShell({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isLoading, mustEnroll2fa, apiFetch, logout, getVisibleModules } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const tourVisible = useSyncExternalStore(
    subscribeToTourChanges,
    () => Boolean(user && !window.localStorage.getItem(`orgflow_tour_seen_${user.id}`)),
    () => false,
  );

  const { data: featureFlags } = useQuery({
    queryKey: ['feature-flags'],
    queryFn: () => apiFetch<Array<{ key: string; enabled: boolean }>>('/admin/feature-flags'),
    enabled: Boolean(user && !mustEnroll2fa),
  });

  const visibleModules = useMemo(
    () => getVisibleModules(featureFlags),
    [getVisibleModules, featureFlags],
  );

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    } else if (!isLoading && user && mustEnroll2fa && pathname !== '/settings/security') {
      router.replace('/settings/security');
    }
  }, [isLoading, user, mustEnroll2fa, pathname, router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const dismissTour = () => {
    if (user) {
      window.localStorage.setItem(`orgflow_tour_seen_${user.id}`, '1');
      window.dispatchEvent(new Event(TOUR_CHANGE_EVENT));
    }
  };

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 dark:bg-slate-950">
        <div className="mx-auto max-w-6xl space-y-4">
          <Skeleton className="h-14 w-full" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Skeleton className="h-36" />
            <Skeleton className="h-36" />
            <Skeleton className="h-36" />
          </div>
        </div>
      </div>
    );
  }

  const filteredPalette = visibleModules.filter(
    (m) =>
      m.title.toLowerCase().includes(paletteQuery.toLowerCase()) ||
      m.description.toLowerCase().includes(paletteQuery.toLowerCase()),
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {mobileNavOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Collapsible Left Sidebar */}
      <aside
        id="app-navigation"
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-64 flex-col border-r border-slate-200 bg-white transition-all duration-200 dark:border-slate-800 dark:bg-slate-900 lg:relative lg:z-auto lg:h-auto ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 ${
          collapsed ? 'lg:w-16' : 'lg:w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          <Link href="/launcher" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white font-bold">
              B
            </div>
            {(!collapsed || mobileNavOpen) && (
              <div className="truncate">
                <div className="text-sm font-semibold leading-tight">BeamOptics</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {user.departmentCode} · {user.primaryRoleCode}
                </div>
              </div>
            )}
          </Link>
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
            className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:block"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-2 overflow-y-auto" aria-label="Main navigation">
          <Link
            href="/launcher"
            onClick={() => setMobileNavOpen(false)}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
              pathname === '/launcher'
                ? 'bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-indigo-300'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Grid className="h-4 w-4 shrink-0" />
            {(!collapsed || mobileNavOpen) && <span>App Launcher</span>}
          </Link>

          {visibleModules.map((mod) => {
            const active = pathname.startsWith(mod.href);
            return (
              <Link
                key={mod.id}
                href={mod.href}
                prefetch={false}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <ModuleIcon name={mod.iconName} className="h-4 w-4 shrink-0" />
                {(!collapsed || mobileNavOpen) && <span className="truncate">{mod.title}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-2 space-y-1 dark:border-slate-800">
          <Link
            href="/settings/security"
            onClick={() => setMobileNavOpen(false)}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
              pathname === '/settings/security'
                ? 'bg-brand-50 text-brand-700 dark:bg-brand-700/20 dark:text-indigo-300'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Shield className="h-4 w-4 shrink-0" />
            {(!collapsed || mobileNavOpen) && <span>Security &amp; 2FA</span>}
          </Link>
          <button
            type="button"
            onClick={async () => {
              setMobileNavOpen(false);
              await logout();
              router.replace('/login');
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {(!collapsed || mobileNavOpen) && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-4">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              aria-controls="app-navigation"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {title ?? 'OrgFlow'}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden sm:inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Quick jump...</span>
              <kbd className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200 dark:bg-slate-900 dark:border-slate-700">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <Link
              href="/settings/security"
              aria-label="Notifications and security"
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Bell className="h-4 w-4" />
            </Link>

            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-800">
              <div className="text-right">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {user.fullName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{user.email}</div>
              </div>
              <Badge variant={user.totpEnabled ? 'success' : 'warning'}>
                {user.totpEnabled ? 'Authenticator 2FA' : 'Authenticator setup'}
              </Badge>
            </div>
          </div>
        </header>

        {/* First-login Onboarding Tour Banner */}
        {tourVisible && (
          <div className="mx-6 mt-4 flex items-center justify-between gap-4 rounded-2xl border border-brand-500/30 bg-brand-50 p-4 dark:bg-brand-700/15">
            <div className="flex items-start gap-3">
              <Sparkles className="h-5 w-5 text-brand-600 mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Welcome to BeamOptics, {user.fullName.split(' ')[0]}!
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Your App Launcher shows only modules enabled for your role ({user.primaryRoleCode}). Press{' '}
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[10px] dark:bg-slate-800">
                    Ctrl+K
                  </kbd>{' '}
                  anytime to jump across workspaces, or manage active devices in Security &amp; 2FA.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissTour}
              className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 shrink-0"
            >
              Got it
            </button>
          </div>
        )}

        <main className="flex-1 p-6">{children}</main>
      </div>

      <AiAssistantWidget
        enabled={
          featureFlags?.find((f) => f.key === 'ai_assistant')?.enabled ?? true
        }
      />

      {/* Ctrl+K Quick Launcher Modal */}
      {paletteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/40 pt-24 p-4 backdrop-blur-sm"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <Command className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Jump to a module or settings..."
                className="w-full bg-transparent text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              {filteredPalette.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setPaletteOpen(false);
                    router.push(m.href);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <div className="flex items-center gap-3">
                    <ModuleIcon name={m.iconName} className="h-4 w-4 text-brand-600" />
                    <div>
                      <div className="text-sm font-medium">{m.title}</div>
                      <div className="text-xs text-slate-500">{m.description}</div>
                    </div>
                  </div>
                  <Badge>{m.phaseLabel}</Badge>
                </button>
              ))}
              {filteredPalette.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-500">
                  No matching permitted modules.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
