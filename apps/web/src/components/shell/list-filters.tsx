'use client';

import { Button, Input, Select } from '@shakti/ui';
import { FilterToggle } from '@shakti/ui/filter-toggle';
import { SearchIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useEffectEvent, useId, useState } from 'react';
import { addressWith, searchToKeep } from './list-filter-address';

/** The search box of a list. */
export interface ListSearch {
  /** Its name in the address. */
  param: string;
  /** What it finds, as its name and in the empty box: "Find an order". */
  label: string;
  /** The least number of letters the list's search takes. */
  least: number;
}

/** One filter: on or off, or one of several choices. */
export type ListFilter = {
  /** Its name in the address. */
  param: string;
  /** What it shows: "Waiting for payment"; for choices, what they are: "Company". */
  label: string;
} & (
  | { options?: undefined }
  | {
      /** What the list shows while none is chosen: "All companies". */
      all: string;
      options: readonly { value: string; label: string }[];
    }
);

/** The address keeps this for a filter that is on. */
const ON = '1';

/** How long the typing rests before the list is searched. */
const TYPING_REST_MS = 300;

/**
 * The search box and the filters of a list, in one row (docs/08-design-system.md §6). Each applies at
 * once and is kept in the address, which the page reads: so the way back, a bookmark and a change
 * of company keep what was chosen. On a phone the row slides sideways inside itself.
 */
export function ListFilters({
  label,
  search,
  filters,
}: {
  /** What the row filters, for screen readers: "Find orders". */
  label: string;
  search?: ListSearch;
  filters: readonly ListFilter[];
}) {
  const t = useTranslations('shell.filters');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const note = useId();

  const kept = search === undefined ? '' : (params.get(search.param) ?? '');
  const [typed, setTyped] = useState(kept);
  const [seen, setSeen] = useState(kept);
  // The way back, or "Clear them", changed the address: the box follows it.
  if (seen !== kept) {
    setSeen(kept);
    if (searchToKeep(typed, search?.least ?? 0) !== kept) setTyped(kept);
  }

  const go = useEffectEvent((change: Record<string, string>) => {
    // Read from the address itself: two quick presses must not undo each other.
    const next = addressWith(pathname, window.location.search, change);
    router.replace(next, { scroll: false });
  });
  const [change, setChange] = useState<Record<string, string> | undefined>();
  useEffect(() => {
    if (change !== undefined) go(change);
  }, [change]);

  const find = useEffectEvent(() => {
    if (search === undefined) return;
    const words = searchToKeep(typed, search.least);
    if (words !== kept) go({ [search.param]: words });
  });
  useEffect(() => {
    const rest = window.setTimeout(find, TYPING_REST_MS);
    return () => {
      window.clearTimeout(rest);
    };
  }, [typed]);

  const names = filters.map((filter) => filter.param);
  const anyOn = kept !== '' || names.some((name) => params.has(name));
  const short =
    search !== undefined && typed.trim() !== '' && searchToKeep(typed, search.least) === '';

  return (
    <div role="search" aria-label={label} className="flex min-w-0 flex-col">
      <div className="flex min-w-0 items-center gap-2 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] md:flex-wrap max-md:[&>*]:shrink-0">
        {search === undefined ? null : (
          <span className="relative flex w-60 max-md:w-52">
            <SearchIcon
              aria-hidden
              className="text-text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              type="search"
              value={typed}
              aria-label={search.label}
              placeholder={search.label}
              aria-describedby={short ? note : undefined}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
              className="pl-9"
            />
          </span>
        )}
        {filters.map((filter) =>
          filter.options === undefined ? (
            <FilterToggle
              key={filter.param}
              on={params.has(filter.param)}
              onChange={(on) => {
                setChange({ [filter.param]: on ? ON : '' });
              }}
            >
              {filter.label}
            </FilterToggle>
          ) : (
            <span key={filter.param} className="flex w-auto max-w-52">
              <Select
                aria-label={filter.label}
                value={params.get(filter.param) ?? ''}
                onChange={(event) => {
                  setChange({ [filter.param]: event.target.value });
                }}
              >
                <option value="">{filter.all}</option>
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </span>
          ),
        )}
        {anyOn ? (
          <Button
            variant="ghost"
            onClick={() => {
              setTyped('');
              setChange(
                Object.fromEntries(
                  [...names, ...(search === undefined ? [] : [search.param])].map((n) => [n, '']),
                ),
              );
            }}
          >
            {t('clear')}
          </Button>
        ) : null}
      </div>
      {/* Always here, so that a screen reader hears the words arrive. */}
      <div id={note} role="status" className="text-text-muted text-body-dense">
        {short ? <p className="pt-1.5">{t('tooShort', { least: search.least })}</p> : null}
      </div>
    </div>
  );
}
