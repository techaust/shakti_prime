'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import { Search } from 'lucide-react';
import {
  useEffect,
  useRef,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Button } from './button';
import { cn } from './cn';
import { DialogOverlay } from './dialog';
import { matchedParts } from './matched-parts';
import { returnFocusHandler } from './return-focus';

export interface PaletteItem {
  id: string;
  label: string;
  /** Other words that find this item, such as a phone number or a company code. */
  keywords?: string[];
  /** One line under the name: what it is, whose, where. */
  detail?: string;
  icon?: ReactNode;
  onSelect: () => void;
}

export interface PaletteGroup {
  /** `goto`, `search` or `actions` (docs/08-design-system.md §6), or any other stable id. */
  id: string;
  heading: string;
  items: readonly PaletteItem[];
  /**
   * Items the caller has already matched to the typed text (a search on the server): shown as
   * they are, not filtered again by the palette. When every group is, the palette also keeps the
   * caller's order, and the first item is the one Enter opens.
   */
  prefiltered?: boolean;
}

const itemValue = (group: PaletteGroup, item: PaletteItem) =>
  `${group.id}:${item.id} ${item.label}`;

/**
 * The list of a palette whose caller orders it. Enter opens the best match, so the choice goes to
 * the first item whenever that changes, such as when a search answers after its page matches are
 * shown, unless the person has already moved it for this text. Before anything is listed there is
 * no choice to move.
 *
 * cmdk holds the choice itself: given it as `value`, cmdk tells a screen reader
 * (`aria-activedescendant`), and scrolls to, the item chosen before.
 */
function BestFirst({
  best,
  query,
  ...props
}: ComponentProps<typeof Command> & { best: string; query: string }) {
  const root = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    moved.current = false;
  }, [query]);
  useEffect(() => {
    if (moved.current || best === '') return;
    // cmdk's own way to its first item.
    root.current?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    moved.current = false;
  }, [best, query]);
  const move = () => {
    if (best !== '') moved.current = true;
  };
  return (
    <Command
      {...props}
      ref={root}
      shouldFilter={false}
      onPointerMove={move}
      onKeyDown={(event) => {
        // cmdk's own keys, Ctrl with N, J, P or K among them.
        const keys = event.ctrlKey ? ['n', 'j', 'p', 'k'] : [];
        if ([...keys, 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) move();
      }}
    />
  );
}

/** A text with the letters that were typed for in it stronger. */
function Matched({ text, typed }: { text: string; typed: string }) {
  return matchedParts(text, typed).map((part, i) =>
    part.match ? (
      <b key={i} className="font-semibold">
        {part.text}
      </b>
    ) : (
      part.text
    ),
  );
}

/** Enter in the list opens the chosen item; on a button of its own beside it, it presses that. */
const ownEnter = {
  onKeyDown: (event: ReactKeyboardEvent) => {
    if (event.key === 'Enter') event.stopPropagation();
  },
};

/** Where the person was when the palette opened: a page has one palette, open once at a time. */
let cameFrom: HTMLElement | null = null;

/**
 * The ⌘K command palette (docs/08-design-system.md §6): the box, and under it what was found in
 * groups, each with its name, one line on what it is and the typed letters stronger. Keyboard
 * first; on a phone it takes the whole screen. Every word comes from the caller's catalogue.
 */
export function CommandPalette({
  open,
  onOpenChange,
  groups,
  title,
  inputLabel,
  closeLabel,
  openLabel,
  keys,
  empty,
  query,
  onQueryChange,
  status,
  notice,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  groups: readonly PaletteGroup[];
  /** The dialog's name for screen readers. */
  title: string;
  /** The search box's label and hint. */
  inputLabel: string;
  closeLabel: string;
  /** The word at the end of the line that Enter opens. */
  openLabel: string;
  /** What the keys do, under the list; left out on a phone, which has none. */
  keys?: ReactNode;
  /** What stands in place of the list when nothing matches, with a button when there is a way on. */
  empty: ReactNode;
  query: string;
  onQueryChange: (query: string) => void;
  /**
   * A sentence read out when it changes, such as how many matches a search found (WCAG 4.1.3).
   * Screen readers only: the list itself shows the matches.
   */
  status?: string;
  /**
   * What stands above the items, such as that the search failed, with a way to try again: with
   * items of another kind in the list, nobody would otherwise see that one kind is missing.
   */
  notice?: ReactNode;
}) {
  // Every group the caller's own match: no filter and no order of the palette's.
  const ranked = groups.length > 0 && groups.every((g) => g.prefiltered === true);
  const filled = groups.filter((g) => g.items.length > 0);
  const [top] = filled;
  const best = top?.items[0] === undefined ? '' : itemValue(top, top.items[0]);
  const nothing = ranked && filled.length === 0;
  const list = (
    <>
      <div className="border-border flex h-14 shrink-0 items-center gap-1 border-b pr-3 pl-4.5 max-md:h-15 max-md:pr-2">
        <Search aria-hidden className="text-text-muted size-4.5 shrink-0" />
        {/* The box fills its row, and the ring round it stands inside: the panel's edge cuts off
            whatever reaches past it. */}
        <Command.Input
          value={query}
          onValueChange={onQueryChange}
          aria-label={inputLabel}
          placeholder={inputLabel}
          className="placeholder:text-text-muted h-11 min-w-0 flex-1 rounded-md bg-transparent px-2.5 text-h3 font-normal focus-visible:-outline-offset-2"
        />
        <DialogPrimitive.Close asChild>
          <Button variant="ghost" size="sm" {...ownEnter}>
            {closeLabel}
          </Button>
        </DialogPrimitive.Close>
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {status ?? ''}
      </div>
      {notice === undefined ? null : (
        <div className="shrink-0 px-3 pt-3" {...ownEnter}>
          {notice}
        </div>
      )}
      {nothing && notice === undefined ? (
        <div className="overflow-y-auto" {...ownEnter}>
          {empty}
        </div>
      ) : null}
      <Command.List
        className={cn(
          'max-h-[min(24rem,60dvh)] overflow-y-auto p-2 max-md:max-h-none max-md:flex-1',
          nothing && 'hidden',
        )}
      >
        {/* cmdk leaves force-mounted items out of its count, so a search that found
                  something of its own must not show the empty message. */}
        {ranked || groups.some((g) => g.prefiltered === true && g.items.length > 0) ? null : (
          <Command.Empty>{empty}</Command.Empty>
        )}
        {filled.map((group) => (
          <Command.Group
            key={group.id}
            heading={group.heading}
            forceMount={group.prefiltered === true}
            className="[&_[cmdk-group-heading]]:text-text-muted [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:font-medium"
          >
            {group.items.map((item) => (
              <Command.Item
                key={item.id}
                value={itemValue(group, item)}
                // A match found by the caller's own search may not read like the typed
                // text (a phone's last digits find a name), so it is always shown and
                // carries the text as a keyword for cmdk's ranking.
                keywords={
                  group.prefiltered === true
                    ? [...(item.keywords ?? []), query]
                    : (item.keywords ?? [])
                }
                forceMount={group.prefiltered === true}
                onSelect={() => {
                  onOpenChange(false);
                  item.onSelect();
                }}
                className="group/item data-[selected=true]:bg-highlight flex min-h-11.5 cursor-pointer items-center gap-3 rounded-md px-2.5 py-1.5 select-none max-md:min-h-14 [&_svg]:text-text-muted [&_svg]:size-4 [&_svg]:shrink-0"
              >
                {item.icon ?? null}
                <span className="min-w-0 flex-1 break-words">
                  <span className="block">
                    <Matched text={item.label} typed={query} />
                  </span>
                  {item.detail === undefined ? null : (
                    <span className="text-text-muted text-body-dense block">
                      <Matched text={item.detail} typed={query} />
                    </span>
                  )}
                </span>
                {/* Not in the item's name: a screen reader hears that Enter opens the choice. */}
                <span
                  aria-hidden
                  className="text-text-muted text-caption hidden group-data-[selected=true]/item:block max-md:group-data-[selected=true]/item:hidden"
                >
                  {openLabel}
                </span>
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      {keys === undefined ? null : (
        <p className="border-border text-text-muted text-caption flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t px-4.5 py-2.5 max-md:hidden">
          {keys}
        </p>
      )}
    </>
  );
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogOverlay />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // It opens from its button and from any place by key, and Radix gives the focus back
          // only to a trigger of its own.
          onOpenAutoFocus={() => {
            const { activeElement } = document;
            cameFrom = activeElement instanceof HTMLElement ? activeElement : null;
          }}
          onCloseAutoFocus={returnFocusHandler(() => [cameFrom], undefined)}
          className={cn(
            'bg-surface text-text border-border shadow-2 fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-160 -translate-x-1/2 overflow-hidden rounded-xl border',
            'max-md:inset-0 max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:rounded-none max-md:border-0',
            'data-[state=open]:animate-dialog-in focus:outline-none [&>[cmdk-root]]:flex [&>[cmdk-root]]:flex-col max-md:[&>[cmdk-root]]:h-full',
          )}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          {ranked ? (
            <BestFirst label={title} loop best={best} query={query}>
              {list}
            </BestFirst>
          ) : (
            <Command label={title} loop>
              {list}
            </Command>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
