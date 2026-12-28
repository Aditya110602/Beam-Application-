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
  depth,
  query,
  expansionMode,
}: {
  person: OrganizationPerson;
  depth: number;
  query: string;
  expansionMode: 'expanded' | 'collapsed';
}) {
  const isRoot = depth === 0;
  const [manuallyExpanded, setManuallyExpanded] = useState(expansionMode === 'expanded');
  const matchingChildren = query
    ? person.children.filter((child) => includesMatch(child, query))
    : person.children;
  const hasChildren = matchingChildren.length > 0;
  const expanded = Boolean(query) || manuallyExpanded;
  const avatarStyle = isRoot
    ? 'bg-white/15 text-white ring-white/20'
    : depth === 1
      ? 'bg-indigo-50 text-indigo-700 ring-indigo-100 dark:bg-indigo-400/15 dark:text-indigo-200 dark:ring-indigo-300/20'
      : 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700';

  return (
    <div className="flex w-full flex-col items-center">
      <article
        className={`relative w-full max-w-[290px] overflow-hidden rounded-2xl border shadow-sm transition-shadow hover:shadow-md ${
          isRoot
            ? 'border-slate-800 bg-slate-900 text-white shadow-slate-900/10 dark:border-indigo-300/20 dark:bg-slate-900'
            : 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
        }`}
      >
        <div className={isRoot ? 'h-1 bg-gradient-to-r from-indigo-400 via-sky-300 to-teal-300' : 'h-1 bg-slate-100 dark:bg-slate-800'} />
        <div className="flex items-start gap-3 px-4 py-4">
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ring-1 ${avatarStyle}`}>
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
        {person.children.length > 0 && !query && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Hide' : 'Show'} ${person.children.length} direct reports for ${person.fullName}`}
            onClick={() => setManuallyExpanded((value) => !value)}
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

      {hasChildren && expanded && (
        <div className={`relative mt-7 w-full ${isRoot ? 'max-w-7xl' : 'max-w-5xl'}`}>
          <span className="absolute -top-7 left-1/2 h-7 border-l-2 border-slate-300 dark:border-slate-700" />
          <div
            className={`relative grid grid-cols-1 items-start gap-x-4 gap-y-7 border-t-2 border-slate-300 pt-7 dark:border-slate-700 sm:grid-cols-2 ${
              isRoot ? 'xl:grid-cols-4' : ''
            }`}
          >
            {matchingChildren.map((child) => (
              <div key={child.id} className="relative flex min-w-0 justify-center px-1 before:absolute before:-top-7 before:left-1/2 before:h-7 before:border-l-2 before:border-slate-300 before:content-[''] dark:before:border-slate-700">
                <PersonCard person={child} depth={depth + 1} query={query} expansionMode={expansionMode} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function OrganizationChart() {
  const [search, setSearch] = useState('');
  const [expansionMode, setExpansionMode] = useState<'expanded' | 'collapsed'>('expanded');
  const query = search.trim().toLowerCase();
  const roots = useMemo(
    () => ORGANIZATION_STRUCTURE.filter((person) => !query || includesMatch(person, query)),
    [query],
  );
  const totalPeople = useMemo(
    () => ORGANIZATION_STRUCTURE.reduce((total, person) => total + countPeople(person), 0),
    [],
  );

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
            onClick={() => setExpansionMode((mode) => (mode === 'expanded' ? 'collapsed' : 'expanded'))}
            disabled={Boolean(query)}
            title={query ? 'Clear search to change branch visibility' : undefined}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {expansionMode === 'expanded' ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {expansionMode === 'expanded' ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      </div>

      {roots.length === 0 ? (
        <div className="m-5 rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700">
          No one matches &quot;{search.trim()}&quot;.
        </div>
      ) : (
        <div className="overflow-x-auto bg-slate-50/70 px-4 py-8 dark:bg-slate-950/40 sm:px-6">
          <div className="mx-auto flex min-w-[320px] max-w-[1280px] flex-col items-center">
            {roots.map((person) => (
              <PersonCard
                key={`${person.id}:${expansionMode}`}
                person={person}
                depth={0}
                query={query}
                expansionMode={expansionMode}
              />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
