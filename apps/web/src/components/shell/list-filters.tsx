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

/** No choice is on its way. */
const NOTHING: Readonly<Record<string, string>> = {};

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

  // What was chosen and is still on its way into the address. It is shown at once, and goes with
  // every later choice: two quick presses must not undo each other.
  const [asked, setAsked] = useState<Readonly<Record<string, string>>>(NOTHING);
  const chosen = (name: string) => asked[name] ?? params.get(name) ?? '';
  if (asked !== NOTHING && Object.keys(asked).every((n) => (params.get(n) ?? '') === asked[n])) {
    setAsked(NOTHING);
  }
  const ask = (change: Readonly<Record<string, string>>) => {
    setAsked((before) => ({ ...before, ...change }));
  };
  const go = useEffectEvent(() => {
    if (asked === NOTHING) return;
    router.replace(addressWith(pathname, params.toString(), asked), { scroll: false });
  });
  useEffect(() => {
    go();
  }, [asked]);

  const kept = search === undefined ? '' : chosen(search.param);
  const [typed, setTyped] = useState(kept);
  const [seen, setSeen] = useState(kept);
  // The way back, or "Clear them", changed the search: the box follows it.
  if (seen !== kept) {
    setSeen(kept);
    if (searchToKeep(typed, search?.least ?? 0) !== kept) setTyped(kept);
  }
  const find = useEffectEvent(() => {
    if (search === undefined) return;
    const words = searchToKeep(typed, search.least);
    if (words !== kept) ask({ [search.param]: words });
  });
  useEffect(() => {
    const rest = window.setTimeout(find, TYPING_REST_MS);
    return () => {
      window.clearTimeout(rest);
    };
  }, [typed]);

  const names = filters.map((filter) => filter.param);
  const anyOn = kept !== '' || names.some((name) => chosen(name) !== '');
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
              on={chosen(filter.param) !== ''}
              onChange={(on) => {
                ask({ [filter.param]: on ? ON : '' });
              }}
            >
              {filter.label}
            </FilterToggle>
          ) : (
            <span key={filter.param} className="flex w-auto max-w-52">
              <Select
                aria-label={filter.label}
                value={chosen(filter.param)}
                onChange={(event) => {
                  ask({ [filter.param]: event.target.value });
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
              ask(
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
