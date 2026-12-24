'use client';

import { Input } from '@shakti/ui';
import { OpenIcon, SearchIcon } from '@shakti/ui/icons';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';

/** A report as its library lists it. */
export interface ListedReport {
  id: string;
  href: Route;
  name: string;
  line: string;
  /** The kind of dates it takes: "Over a period". */
  dates: string;
}

export interface ListedGroup {
  id: string;
  name: string;
  reports: readonly ListedReport[];
}

/** Above this many a search box stands over the list. */
const FIND_FROM = 9;

/** The groups with only the reports whose name or line holds every word typed. */
export function matching(groups: readonly ListedGroup[], typed: string): ListedGroup[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return groups
    .map((group) => ({
      ...group,
      reports: group.reports.filter((report) => {
        const text = `${group.name} ${report.name} ${report.line}`.toLowerCase();
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.reports.length > 0);
}

/**
 * The library of reports (docs/runs/phase7/vs-insight.md point 1): a group's name with its reports
 * beside it, each a row that opens as a whole. The search box filters the list in the page, and
 * shows only where there are more than eight to look through.
 */
export function ReportList({
  groups,
  findLabel,
  nothingFound,
}: {
  groups: readonly ListedGroup[];
  findLabel: string;
  nothingFound: string;
}) {
  const [typed, setTyped] = useState('');
  const shown = matching(groups, typed);
  const many = groups.reduce((n, group) => n + group.reports.length, 0) >= FIND_FROM;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {many ? (
        <span className="relative flex w-full max-w-72 max-md:max-w-none">
          <SearchIcon
            aria-hidden
            className="text-text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            type="search"
            aria-label={findLabel}
            placeholder={findLabel}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
            className="pl-9"
          />
        </span>
      ) : null}
      {/* Always here, so that a listener hears it when the last report goes. */}
      <p role="status" className="text-text-muted empty:hidden">
        {shown.length === 0 ? nothingFound : null}
      </p>
      {/* By the room of the list and the size of its text: a report's name never stands in a
          column of a word, so what is beside it goes under it. */}
      <div className="border-border divide-border @container divide-y border-y empty:hidden">
        {shown.map((group) => (
          <section
            key={group.id}
            aria-labelledby={`reports-${group.id}`}
            className="grid gap-x-6 py-4 @2xl:grid-cols-[9rem_minmax(0,1fr)]"
          >
            <h2 id={`reports-${group.id}`} className="text-h3 py-2">
              {group.name}
            </h2>
            <ul className="min-w-0">
              {group.reports.map((report) => (
                <li key={report.id}>
                  <Link
                    href={report.href}
                    className="hover:bg-surface-2 -mx-3 flex items-center gap-x-5 rounded-md px-3 py-2"
                  >
                    <span className="flex min-w-0 grow flex-col gap-x-5 @2xl:flex-row @2xl:items-center">
                      <span className="min-w-0 grow">
                        <span className="block font-semibold">{report.name}</span>
                        <span className="text-text-muted block">{report.line}</span>
                      </span>
                      <span className="text-text-muted text-body-dense shrink-0">
                        {report.dates}
                      </span>
                    </span>
                    <OpenIcon aria-hidden className="text-text-subtle size-4 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
