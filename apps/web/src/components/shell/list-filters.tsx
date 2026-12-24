'use client';

import { Button, Input, Select } from '@shakti/ui';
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
  type ReactNode,
} from 'react';
import { formatCount } from '../../screens/format';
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
 * of company keep what was chosen. On a phone the row slides sideways inside itself, and how many
 * are chosen stands beside it with "Clear".
 */
export function ListFilters({
  label,
  search,
  filters,
  startsOver = [],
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
  // The way back, or "Clear", changed the search: the box follows it.
  if (seen !== kept) {
    setSeen(kept);
    if (searchToKeep(typed, search?.least ?? 0) !== kept) setTyped(kept);
  }
  const find = useEffectEvent(() => {
    if (search === undefined) return;
    const words = searchToKeep(typed, search.least);
    if (words !== kept) ask({ [search.param]: words });
  });
  const follow = useEffectEvent(() => {
    setTyped(kept);
  });
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let waiting = true;
    const stop = () => {
      waiting = false;
      window.clearTimeout(rest);
    };
    const rest = window.setTimeout(find, TYPING_REST_MS);
    // A press or a key anywhere else ends the wait before it does its own work: the words are asked
    // for at once, and a page that the press opens comes after them and wins. Asked for later, they
    // would take the person back from the page on its way.
    const elsewhere = (event: Event) => {
      if (!waiting || row.current?.contains(event.target as Node)) return;
      stop();
      find();
    };
    document.addEventListener('click', elsewhere, true);
    document.addEventListener('keydown', elsewhere, true);
    // The way back and forward has gone by the time it is heard of: words not asked for are dropped.
    // A link pressed within the same moment has asked for them on the way out, and the browser may
    // not have kept that address: the way back from its page can then show the list with no words.
    // That is accepted: holding the link until the list has answered would make every press wait.
    const gone = () => {
      if (!waiting) return;
      stop();
      follow();
    };
    window.addEventListener('popstate', gone);
    return () => {
      stop();
      document.removeEventListener('click', elsewhere, true);
      document.removeEventListener('keydown', elsewhere, true);
      window.removeEventListener('popstate', gone);
    };
  }, [typed]);

  const names = filters.map((filter) => filter.param);
  const on = names.filter((name) => chosen(name) !== '').length + (kept === '' ? 0 : 1);
  const anyOn = on > 0;
  const short =
    search !== undefined && typed.trim() !== '' && searchToKeep(typed, search.least) === '';

  const controls = [
    ...(search === undefined
      ? []
      : [
          <span
            key={search.param}
            className="relative flex max-w-full min-w-60 flex-col max-md:min-w-52"
          >
            {/* Unseen, it makes the box as wide as its hint. The browser's own cross, which keeps
                its room even while the box is empty, comes with the first letter. */}
            <span aria-hidden className="invisible h-0 pr-4 pl-9 whitespace-nowrap">
              {search.label}
            </span>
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
              className="pl-9 placeholder-shown:[&::-webkit-search-cancel-button]:hidden"
            />
          </span>,
        ]),
    ...filters.map((filter) =>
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
        // As wide as what is chosen, which is never cut (`globals.css`); a browser that cannot takes
        // the longest.
        <span key={filter.param} className="flex w-auto max-w-full">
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
    ),
  ];

  const clear = (className: string, count?: ReactNode) => (
    <Button
      variant="ghost"
      className={className}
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
      {count}
    </Button>
  );

  return (
    <div role="search" aria-label={label} className="flex min-w-0 flex-col">
      <div className="flex min-w-0 items-center max-md:-mr-4">
        <div
          ref={row}
          data-slides
          className="flex min-w-0 flex-1 items-center gap-2 max-md:-ml-4 max-md:overflow-x-auto max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] md:flex-wrap max-md:[&>*]:shrink-0"
        >
          {controls.slice(0, -1)}
          {/* The last one and the button go to the next line together, so the button never stands alone
            there. Its place is kept while there is nothing to clear, so the first choice moves none. */}
          <span className="flex max-w-full min-w-0 items-center gap-2">
            {controls.at(-1)}
            {clear(anyOn ? 'max-md:hidden' : 'invisible max-md:hidden')}
          </span>
        </div>
        {/* On a phone most of the row is out of sight, so how much is chosen, and the way to clear
            it, stand beside it and do not slide away. */}
        {anyOn
          ? clear(
              'shrink-0 md:hidden',
              <span className="bg-accent-soft text-accent-text text-caption rounded-full px-1.5">
                {formatCount(on)}
              </span>,
            )
          : null}
      </div>
      {/* Always here, so that a screen reader hears the words arrive. */}
      <div id={note} role="status" className="text-text-muted text-body-dense">
        {short ? <p className="pt-1.5">{t('tooShort', { least: search.least })}</p> : null}
      </div>
    </div>
  );
}
