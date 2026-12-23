'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import { Search } from 'lucide-react';
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { cn } from './cn';
import { DialogOverlay } from './dialog';
import { returnFocusHandler } from './return-focus';

export interface PaletteItem {
  id: string;
  label: string;
  /** Other words that find this item, such as a phone number or a company code. */
  keywords?: string[];
  hint?: ReactNode;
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

/**
 * The ⌘K command palette (docs/08-design-system.md §6): groups Go to, Search and Actions, keyboard first. Every
 * word comes from the caller's catalogue.
 */
export function CommandPalette({
  open,
  onOpenChange,
  groups,
  title,
  inputLabel,
  emptyLabel,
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
  emptyLabel: ReactNode;
  query: string;
  onQueryChange: (query: string) => void;
  /**
   * A sentence read out when it changes, such as how many matches a search found (WCAG 4.1.3).
   * Screen readers only: the list itself shows the matches.
   */
  status?: string;
  /**
   * A sentence shown above the items, such as that the search failed: with items of another kind
   * in the list, nobody would otherwise see that one kind is missing. Say it in `status` as well,
   * which reads it out.
   */
  notice?: ReactNode;
}) {
  /** Where the person was when it opened. */
  const cameFrom = useRef<HTMLElement | null>(null);
  // Every group the caller's own match: no filter and no order of the palette's.
  const ranked = groups.length > 0 && groups.every((g) => g.prefiltered === true);
  const filled = groups.filter((g) => g.items.length > 0);
  const [top] = filled;
  const best = top?.items[0] === undefined ? '' : itemValue(top, top.items[0]);
  const list = (
    <>
      <div className="border-border flex items-center gap-2 border-b px-3">
        <Search aria-hidden className="text-text-subtle size-4 shrink-0" />
        <Command.Input
          value={query}
          onValueChange={onQueryChange}
          aria-label={inputLabel}
          placeholder={inputLabel}
          className="placeholder:text-text-subtle h-12 w-full bg-transparent outline-none"
        />
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {status ?? ''}
      </div>
      {notice === undefined ? null : (
        <p className="text-text-muted px-3 py-6 text-center">{notice}</p>
      )}
      <Command.List className="max-h-[min(24rem,60dvh)] overflow-y-auto p-2">
        {/* cmdk leaves force-mounted items out of its count, so a search that found
                  something of its own must not show the empty message. */}
        {ranked && filled.length === 0 && notice === undefined ? (
          <div role="presentation" className="text-text-muted px-3 py-6 text-center">
            {emptyLabel}
          </div>
        ) : null}
        {ranked || groups.some((g) => g.prefiltered === true && g.items.length > 0) ? null : (
          <Command.Empty className="text-text-muted px-3 py-6 text-center">
            {emptyLabel}
          </Command.Empty>
        )}
        {filled.map((group) => (
          <Command.Group
            key={group.id}
            heading={group.heading}
            forceMount={group.prefiltered === true}
            className="[&_[cmdk-group-heading]]:text-text-subtle [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:font-medium"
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
                className="data-[selected=true]:bg-highlight flex h-9 cursor-default items-center gap-2 rounded-md px-2 select-none max-md:h-control-phone [&_svg]:text-text-muted [&_svg]:size-4"
              >
                {item.icon ?? null}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.hint === undefined ? null : (
                  // On a phone these words give way, so a name or a number is read whole.
                  <span className="text-text-muted text-caption max-md:max-w-3/10 max-md:shrink-0 max-md:truncate">
                    {item.hint}
                  </span>
                )}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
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
            cameFrom.current = activeElement instanceof HTMLElement ? activeElement : null;
          }}
          onCloseAutoFocus={(event) => {
            returnFocusHandler(() => [cameFrom.current], undefined)(event);
          }}
          className={cn(
            'bg-surface text-text border-border-strong shadow-2 fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border',
            'data-[state=open]:animate-dialog-in focus:outline-none max-md:top-4',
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
