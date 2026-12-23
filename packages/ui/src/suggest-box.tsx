'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Button } from './button';
import { ICON_SIZE, SearchIcon } from './icons';
import { Input } from './input';
import { join } from './join';
import {
  suggestPlace,
  suggestSearch,
  wordsOf,
  type FindSuggestions,
  type SuggestState,
} from './suggest-search';

export type { FindSuggestions } from './suggest-search';

export interface SuggestWords {
  /** What the list holds, for screen readers: "Items and kits". */
  list: string;
  /** While the answer is on its way: "Looking for items". */
  waiting: string;
  /** What to do when nothing is found: "No item has that name or code. Try part of the code." */
  nothing: string;
  /** What to do when the search failed. */
  failed: string;
  /** The button beside it: "Try again". */
  again: string;
  /** Under the list and read out: "8 items", or that more are there and how to narrow them. */
  found: (count: number) => string;
}

export interface SuggestBoxProps<T> {
  /** What is in the box; the caller keeps it, and empties it or writes the chosen name in it. */
  text: string;
  /** The person typed: whatever was chosen before is no longer what the box says. */
  onTextChange: (text: string) => void;
  /**
   * Asks the server for the first few, and rejects when that did not work (`FindSuggestions`); it is
   * told when its answer is no longer wanted.
   */
  find: FindSuggestions<T>;
  itemKey: (item: T) => string;
  /** How one is drawn, in words alone: a button or a link in it could not be reached. */
  item: (item: T) => ReactNode;
  /** The focus is still in the box; an added line may take it to its quantity. */
  onChoose: (item: T) => void;
  words: SuggestWords;
  /** The fewest letters worth a search; say so in the field's helper. */
  from?: number;
  name?: string;
  placeholder?: string;
  maxLength?: number;
}

/** Room for the first two or three, in pixels. */
const LEAST_ROOM = 150;
/** With less than this the line under the list scrolls with it; in `rem`, as large text needs more. */
const ROOM_FOR_LINE = 9;

const canPopOver = () => 'popover' in HTMLElement.prototype;

/**
 * A search box with suggestions (docs/08-design-system.md §6), inside a `Field`, which names it.
 * The caller finds them; the box shows only the answer to the last words typed. The arrow keys
 * move through the list while the focus stays in the box, Enter chooses, Escape closes the list
 * and nothing else. Nothing is chosen by itself, and Enter never sends the form around the box
 * while the list is open. The list lies over the page or the dialog that holds the box, inside
 * what a phone's keyboard leaves in sight.
 */
export function SuggestBox<T>({
  text,
  onTextChange,
  find,
  itemKey,
  item: drawn,
  onChoose,
  words,
  from = 2,
  name,
  placeholder,
  maxLength,
}: SuggestBoxProps<T>) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<SuggestState<T>>({ kind: 'closed' });
  const [search] = useState(() => suggestSearch<T>(setState, from));
  const [active, setActive] = useState<string>();
  useEffect(() => search.close, [search]);
  useEffect(() => {
    search.drawn(text);
  });

  const open = state.kind !== 'closed';
  const items = state.kind === 'found' ? state.items : [];
  const at = items.findIndex((item) => itemKey(item) === active);
  const optionId = (index: number) => `${id}-${String(index)}`;

  const place = () => {
    const box = root.current?.getBoundingClientRect();
    if (box === undefined || popup.current === null) return 0;
    const seen = window.visualViewport;
    const found = suggestPlace(box, {
      left: seen?.offsetLeft ?? 0,
      top: seen?.offsetTop ?? 0,
      width: seen?.width ?? window.innerWidth,
      height: seen?.height ?? window.innerHeight,
    });
    const px = (value: number) => `${String(value)}px`;
    Object.assign(popup.current.style, {
      left: px(found.left),
      top: px(found.top),
      // By its own height and not from the window's foot, whose place is another one on a phone that
      // shows a page wider than itself.
      translate: found.above ? '0 -100%' : 'none',
      width: px(found.width),
      maxHeight: px(found.maxHeight),
    });
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    popup.current.toggleAttribute('data-tight', found.maxHeight < ROOM_FOR_LINE * rem);
    return found.maxHeight;
  };
  // The page may move the box at any time, so every drawing puts the list beside it again.
  useLayoutEffect(() => {
    if (open) place();
  });
  useLayoutEffect(() => {
    if (!open) return undefined;
    // The browser's top layer: no dialog clips the list and nothing covers it, and it is still
    // inside the dialog for the keyboard and for a screen reader.
    const list = popup.current;
    if (canPopOver() && list?.matches(':popover-open') === false) list.showPopover();
    // With a phone's keyboard open there may be no room on either side: the box goes to the top.
    if (place() < LEAST_ROOM) {
      root.current?.scrollIntoView({ block: 'start' });
      place();
    }
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || !(event.target instanceof Node)) return;
      if (root.current?.contains(event.target) !== true) return;
      // Heard before a dialog's own listener, which would close the dialog with the list.
      event.stopPropagation();
      event.preventDefault();
      search.close();
      root.current.querySelector('input')?.focus();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [open, search]);
  useEffect(() => {
    if (at >= 0)
      document.getElementById(`${id}-${String(at)}`)?.scrollIntoView({ block: 'nearest' });
  }, [at, id]);

  const choose = (item: T) => {
    setActive(undefined);
    search.close();
    onChoose(item);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Enter and the arrows belong to the keyboard that is still composing a word.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        search.typed(text, find);
        return;
      }
      if (items.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next =
        at < 0 && step < 0 ? items.length - 1 : (at + step + items.length) % items.length;
      const item = items[next];
      if (item !== undefined) setActive(itemKey(item));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      const item = items[at];
      if (item !== undefined) choose(item);
    }
  };

  const said = {
    closed: '',
    waiting: state.kind === 'waiting' && state.long ? words.waiting : '',
    found: state.kind === 'found' ? words.found(items.length) : '',
    nothing: words.nothing,
    failed: words.failed,
  }[state.kind];
  return (
    <div
      ref={root}
      className="relative min-w-0 scroll-mt-20"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) search.close();
      }}
    >
      <Input
        role="combobox"
        aria-expanded={state.kind === 'found'}
        aria-controls={state.kind === 'found' ? `${id}-list` : undefined}
        aria-autocomplete="list"
        aria-activedescendant={at < 0 ? undefined : optionId(at)}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        name={name}
        placeholder={placeholder}
        maxLength={maxLength}
        value={text}
        onChange={(event) => {
          if (wordsOf(event.target.value) !== wordsOf(text)) setActive(undefined);
          onTextChange(event.target.value);
          search.typed(event.target.value, find);
        }}
        onKeyDown={onKeyDown}
        className="scroll-mt-20 pl-9"
      />
      <SearchIcon
        aria-hidden
        className={join(
          ICON_SIZE.inline,
          'text-text-muted pointer-events-none absolute inset-y-0 left-3 my-auto',
        )}
      />
      <span role="status" className="sr-only">
        {said}
      </span>
      {open ? (
        <div
          ref={popup}
          popover="manual"
          // The browser would give a box that scrolls a stop of its own for the Tab key.
          tabIndex={-1}
          // A press in the list leaves the focus, and a phone's keyboard, where they are.
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          className="border-border-strong bg-surface text-text shadow-2 group/list fixed inset-auto z-50 m-0 flex flex-col overflow-hidden rounded-lg border p-0 data-tight:block data-tight:overflow-y-auto data-tight:overscroll-contain"
        >
          {state.kind === 'found' ? (
            <>
              <ul
                id={`${id}-list`}
                role="listbox"
                tabIndex={-1}
                aria-label={words.list}
                className="min-h-0 overflow-y-auto overscroll-contain p-1 group-data-tight/list:overflow-visible"
              >
                {items.map((item, i) => (
                  <li
                    key={itemKey(item)}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === at}
                    onClick={() => {
                      choose(item);
                    }}
                    onPointerMove={(event) => {
                      // A finger on its way down the list points at nothing.
                      if (event.pointerType === 'mouse') setActive(itemKey(item));
                    }}
                    className={join(
                      'max-md:min-h-control-phone flex cursor-pointer flex-col justify-center rounded-md px-2 py-1.5 break-words',
                      i === at && 'bg-surface-3 outline-focus outline-2 -outline-offset-2',
                    )}
                  >
                    {drawn(item)}
                  </li>
                ))}
              </ul>
              <p className="text-text-muted border-border text-caption shrink-0 border-t px-3 py-1.5">
                {said}
              </p>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 overflow-y-auto px-3 py-2 group-data-tight/list:overflow-visible">
              <p
                className={join(
                  'min-w-0 break-words',
                  state.kind === 'failed' ? 'text-danger' : 'text-text-muted',
                )}
              >
                {state.kind === 'waiting' ? words.waiting : said}
              </p>
              {state.kind === 'failed' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    root.current?.querySelector('input')?.focus();
                    search.again(find);
                  }}
                >
                  {words.again}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
