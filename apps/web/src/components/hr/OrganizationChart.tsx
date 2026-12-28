'use client';

import { ChevronDown, ChevronRight, Crown, GitBranch, Search, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/primitives';
import { ORGANIZATION_STRUCTURE, type OrganizationPerson } from '@/lib/organization-structure';

function includesMatch(person: OrganizationPerson, query: string): boolean {
  const ownMatch = `${person.fullName} ${person.title ?? ''}`.toLowerCase().includes(query);
  return ownMatch || person.children.some((child) => includesMatch(child, query));
}

function countPeople(person: OrganizationPerson): number {
  return 1 + person.children.reduce((total, child) => total + countPeople(child), 0);
}

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ''}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`.toUpperCase();
}

function PersonCard({
  person,
  isRoot = false,
  expanded,
  onToggle,
}: {
  person: OrganizationPerson;
  isRoot?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  return (
    <article
      className={`relative h-full w-full overflow-hidden rounded-2xl border shadow-sm transition-shadow hover:shadow-md ${
        isRoot
          ? 'border-slate-800 bg-slate-900 text-white shadow-slate-900/10 dark:border-indigo-300/20 dark:bg-slate-900'
          : 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
      }`}
    >
      <div className={isRoot ? 'h-1 bg-gradient-to-r from-indigo-400 via-sky-300 to-teal-300' : 'h-1 bg-slate-100 dark:bg-slate-800'} />
      <div className="flex min-h-[92px] items-start gap-3 px-4 py-4">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ring-1 ${
            isRoot
              ? 'bg-white/15 text-white ring-white/20'
              : 'bg-indigo-50 text-indigo-700 ring-indigo-100 dark:bg-indigo-400/15 dark:text-indigo-200 dark:ring-indigo-300/20'
          }`}
        >
          {initials(person.fullName)}
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          {isRoot && (
            <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-indigo-100">
              <Crown className="h-3 w-3" /> Company leadership
            </div>
          )}
          <h3 className={`text-sm font-semibold leading-snug ${isRoot ? 'text-white' : 'text-slate-900 dark:text-slate-100'}`}>
            {person.fullName}
          </h3>
          {person.title && (
            <p className={`mt-1 text-xs font-medium ${isRoot ? 'text-slate-300' : 'text-indigo-700 dark:text-indigo-300'}`}>
              {person.title}
            </p>
          )}
        </div>
      </div>
      {onToggle && person.children.length > 0 && (
        <button
          type="button"
          aria-expanded={Boolean(expanded)}
          aria-label={`${expanded ? 'Hide' : 'Show'} ${person.children.length} direct reports for ${person.fullName}`}
          onClick={onToggle}
          className={`flex w-full items-center justify-center gap-2 border-t px-4 py-2.5 text-xs font-semibold transition ${
            isRoot
              ? 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-indigo-950/50'
          }`}
        >
          {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          {person.children.length} direct {person.children.length === 1 ? 'report' : 'reports'}
        </button>
      )}
    </article>
  );
}

export function OrganizationChart() {
  const [search, setSearch] = useState('');
  const [showDirectReports, setShowDirectReports] = useState(true);
  const root = ORGANIZATION_STRUCTURE[0];
  const managerIds = root?.children.filter((person) => person.children.length > 0).map((person) => person.id) ?? [];
  const [expandedManagerIds, setExpandedManagerIds] = useState<Set<string>>(() => new Set(managerIds));
  const query = search.trim().toLowerCase();

  const visibleDirectReports = useMemo(
    () => root?.children.filter((person) => !query || includesMatch(person, query)) ?? [],
    [query, root],
  );
  const rootMatches = Boolean(root && (!query || includesMatch(root, query)));
  const visibleBranches = visibleDirectReports
    .filter((person) => person.children.length > 0)
    .map((person) => ({
      person,
      reports: person.children.filter((child) => !query || includesMatch(child, query)),
    }))
    .filter(({ person, reports }) => reports.length > 0 && (Boolean(query) || expandedManagerIds.has(person.id)));
  const totalPeople = useMemo(
    () => ORGANIZATION_STRUCTURE.reduce((total, person) => total + countPeople(person), 0),
    [],
  );
  const allExpanded = showDirectReports && managerIds.every((id) => expandedManagerIds.has(id));

  function toggleManager(id: string) {
    setExpandedManagerIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allExpanded) {
      setShowDirectReports(false);
      setExpandedManagerIds(new Set());
      return;
    }
    setShowDirectReports(true);
    setExpandedManagerIds(new Set(managerIds));
  }

  return (
    <Card className="overflow-hidden border-slate-200 p-0 dark:border-slate-800">
      <div className="flex flex-col gap-4 border-b border-slate-200 bg-gradient-to-r from-white via-slate-50 to-indigo-50/60 p-5 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300">
            <GitBranch className="h-4 w-4" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em]">People &amp; Culture</span>
          </div>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">Organization structure</h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Users className="h-3.5 w-3.5" /> {totalPeople} people across the reporting structure
          </p>
        </div>
        <div className="flex w-full gap-2 sm:max-w-lg">
          <label className="relative block min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search names or titles"
              aria-label="Search the organization chart"
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-xs outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <button
            type="button"
            onClick={toggleAll}
            disabled={Boolean(query)}
            title={query ? 'Clear search to change branch visibility' : undefined}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {allExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {allExpanded ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      </div>

      {!root || !rootMatches ? (
        <div className="m-5 rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700">
          No one matches &quot;{search.trim()}&quot;.
        </div>
      ) : (
        <div className="bg-slate-50/70 px-4 py-8 dark:bg-slate-950/40 sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-col items-center">
            <div className="w-full max-w-sm">
              <PersonCard
                person={root}
                isRoot
                expanded={query ? visibleDirectReports.length > 0 : showDirectReports}
                onToggle={query ? undefined : () => setShowDirectReports((value) => !value)}
              />
            </div>

            {visibleDirectReports.length > 0 && (query || showDirectReports) && (
              <div className="relative mt-8 w-full">
                <span className="absolute -top-8 left-1/2 h-8 border-l-2 border-slate-300 dark:border-slate-700" />
                <div className="border-t-2 border-slate-300 pt-6 dark:border-slate-700">
                  <p className="mb-4 text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                    Direct reports
                  </p>
                  <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {visibleDirectReports.map((person) => (
                      <div key={person.id} className="flex min-w-0">
                        <PersonCard
                          person={person}
                          expanded={expandedManagerIds.has(person.id)}
                          onToggle={person.children.length > 0 && !query ? () => toggleManager(person.id) : undefined}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {visibleBranches.length > 0 && (
              <div className="mt-7 grid w-full grid-cols-1 gap-4 xl:grid-cols-2">
                {visibleBranches.map(({ person, reports }) => (
                  <section
                    key={person.id}
                    aria-labelledby={`branch-${person.id}`}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-900">
                      <div>
                        <h3 id={`branch-${person.id}`} className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Direct reports to {person.fullName}
                        </h3>
                        {person.title && <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{person.title}</p>}
                      </div>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-300">
                        {reports.length} {reports.length === 1 ? 'person' : 'people'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2">
                      {reports.map((report) => (
                        <PersonCard key={report.id} person={report} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
