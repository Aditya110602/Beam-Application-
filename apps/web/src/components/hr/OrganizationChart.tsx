'use client';

import { ChevronDown, ChevronRight, GitBranch, Search } from 'lucide-react';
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

function PersonCard({
  person,
  depth,
  query,
}: {
  person: OrganizationPerson;
  depth: number;
  query: string;
}) {
  const [manuallyExpanded, setManuallyExpanded] = useState(depth === 0);
  const matchingChildren = query
    ? person.children.filter((child) => includesMatch(child, query))
    : person.children;
  const hasChildren = matchingChildren.length > 0;
  const expanded = Boolean(query) || manuallyExpanded;
  const color = ['bg-indigo-600', 'bg-emerald-600', 'bg-violet-600', 'bg-amber-600'][depth % 4];

  return (
    <div className="flex w-full flex-col items-center">
      <Card className="relative w-60 overflow-hidden border-slate-200 p-0 dark:border-slate-700">
        <div className="h-8 bg-slate-100 dark:bg-slate-800" />
        <div className={`absolute left-1/2 top-0 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-base font-semibold text-white ring-4 ring-white dark:ring-slate-900 ${color}`}>
          {person.fullName.trim().charAt(0).toUpperCase()}
        </div>
        <div className="min-h-20 px-3 pb-3 pt-1 text-center">
          <div className="line-clamp-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            {person.fullName}
          </div>
          {person.title && (
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{person.title}</div>
          )}
        </div>
        {hasChildren && !query && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Hide' : 'Show'} ${matchingChildren.length} direct reports for ${person.fullName}`}
            onClick={() => setManuallyExpanded((value) => !value)}
            className="flex w-full items-center justify-center gap-1.5 border-t border-slate-200 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-brand-50 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-indigo-950/50"
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            {matchingChildren.length} people
          </button>
        )}
      </Card>

      {hasChildren && expanded && (
        <div className="relative mt-5 w-[min(88vw,960px)] border-t border-slate-300 px-2 pt-5 dark:border-slate-700">
          <span className="absolute -top-5 left-1/2 h-5 border-l border-slate-300 dark:border-slate-700" />
          <div className="grid grid-cols-1 items-start gap-x-3 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
            {matchingChildren.map((child) => (
              <div key={child.id} className="relative flex justify-center px-1 pt-5 before:absolute before:left-1/2 before:top-0 before:h-5 before:border-l before:border-slate-300 before:content-[''] dark:before:border-slate-700">
                <PersonCard person={child} depth={depth + 1} query={query} />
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
    <Card className="space-y-4 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <GitBranch className="h-4 w-4 text-brand-600" /> Organization chart
          </h2>
          <p className="mt-1 text-xs text-slate-500">{totalPeople} people in the company structure</p>
        </div>
        <label className="relative block w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Find a person or title"
            aria-label="Search the organization chart"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-900"
          />
        </label>
      </div>

      {roots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700">
          No one matches “{search.trim()}”.
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-950/50">
          <div className="space-y-12 py-4">
            {roots.map((person) => (
              <PersonCard key={person.id} person={person} depth={0} query={query} />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
