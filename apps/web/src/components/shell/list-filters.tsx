'use client';

import { Button, cn, Input, Select } from '@shakti/ui';
import { FilterToggle } from '@shakti/ui/filter-toggle';
import { SearchIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  startTransition,
  useEffect,
  useEffectEvent,
  useId,
  useOptimistic,
  useRef,
  useState,
} from 'react';
import { addressWith, searchToKeep } from './list-filter-address';

/** The search box of a list. */
export interface ListSearch {
  /** Its name in the address. */
  param: string;
  /** What it finds, as its name and in the empty box: "Find an order". */
  label: string;
  /** What stands in the empty box when the label is too long for it. */
  hint?: string;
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
      /** The choices are people: the box keeps one width, whatever the longest name is. */
      ofPeople?: boolean;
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
 * of company keep what was chosen. On a phone the row slides sideways inside itself, and a search
 * box takes the room there is beside it, or with `wraps` stands on lines of its own, the search over
 * the filters.
 */
export function ListFilters({
  label,
  search,
  filters,
  startsOver = [],
  wraps = false,
}: {
  /** What the row filters, for screen readers: "Find orders". */
  label: string;
  search?: ListSearch;
  filters: readonly ListFilter[];
  /**
   * What else of the address a choice takes off, by name: the page or the cursor of a list that
   * keeps its place there, since a list with other rows starts at its first.
   */
  startsOver?: readonly string[];
  /** For a list of few filters: a phone shows them all, and none runs past the edge. */
  wraps?: boolean;
}) {
  const t = useTranslations('shell.filters');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const note = useId();

  // What was chosen, shown at once until the address that carries it has arrived, or has failed to.
  // Each choice goes with the ones before it that are still on their way, so that two quick presses
  // do not undo each other; one that takes the last back is asked for as well, and stops it.
  const [asked, addAsked] = useOptimistic(
    NOTHING,
    (before, change: Readonly<Record<string, string>>) => ({ ...before, ...change }),
  );
  const chosen = (name: string) => asked[name] ?? params.get(name) ?? '';
  const ask = (change: Readonly<Record<string, string>>) => {
    startTransition(() => {
      addAsked(change);
      router.replace(
        addressWith(pathname, params.toString(), { ...asked, ...change }, startsOver),
        { scroll: false },
      );
    });
  };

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
  const row = useRef<HTMLDivElement>(null);
  const anyOn = kept !== '' || names.some((name) => chosen(name) !== '');
  const short =
    search !== undefined && typed.trim() !== '' && searchToKeep(typed, search.least) === '';

  return (
    <div role="search" aria-label={label} className="flex min-w-0 flex-col">
      <div
        ref={row}
        className={cn(
          'flex min-w-0 items-center gap-2',
          wraps
            ? 'flex-wrap'
            : 'max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] md:flex-wrap max-md:[&>*]:shrink-0',
        )}
      >
        {search === undefined ? null : (
          <span
            className={cn(
              'relative flex',
              wraps ? 'w-72 max-md:w-full' : 'w-60 max-md:w-52 max-md:grow',
            )}
          >
            <SearchIcon
              aria-hidden
              className="text-text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              type="search"
              value={typed}
              aria-label={search.label}
              placeholder={search.hint ?? search.label}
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
            <span
              key={filter.param}
              className={cn(
                'flex',
                filter.ofPeople === true ? 'w-52' : 'w-auto max-w-52',
                wraps && 'max-md:max-w-full max-md:grow',
              )}
            >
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
              // This button goes with what it clears; the keyboard's place is then the first box.
              row.current?.querySelector<HTMLElement>('input, select, button')?.focus();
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
