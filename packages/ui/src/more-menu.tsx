'use client';

import type { ComponentProps, ElementType, ReactNode, Ref } from 'react';
import { Button } from './button';
import { DeferredMenu, type DropdownMenuParts } from './deferred-menu';
import { MoreIcon } from './icons';

/** One action of the menu: it does something here, or it opens a page. */
export type MoreItem = {
  id: string;
  label: ReactNode;
  /** From the table of icons. */
  icon?: ReactNode;
  /** It cannot be taken back: it stands last, under a line, in the danger colour. */
  serious?: boolean;
  /** Why it cannot be done now, under its name; the item is read out but does nothing. */
  unavailableBecause?: ReactNode;
} & ({ onSelect: () => void; href?: undefined } | { href: string; onSelect?: undefined });

function Item({
  item,
  menu,
  linkAs: Link,
}: {
  item: MoreItem;
  menu: DropdownMenuParts;
  linkAs: ElementType<ComponentProps<'a'>>;
}) {
  const danger = item.serious === true ? 'text-danger [&_svg]:text-danger' : undefined;
  if (item.unavailableBecause !== undefined) {
    return (
      <menu.DropdownMenuItem
        // Not `disabled`: the keyboard would pass over it and nobody would hear the reason.
        aria-disabled
        onSelect={(event) => {
          event.preventDefault();
        }}
        className="text-text-muted h-auto max-w-72 items-start py-1.5 max-md:h-auto"
      >
        {item.icon}
        <span className="min-w-0">
          <span className="block">{item.label}</span>
          <span className="text-caption block break-words">{item.unavailableBecause}</span>
        </span>
      </menu.DropdownMenuItem>
    );
  }
  if (item.href !== undefined) {
    return (
      <menu.DropdownMenuItem asChild className={danger}>
        <Link href={item.href}>
          {item.icon}
          {item.label}
        </Link>
      </menu.DropdownMenuItem>
    );
  }
  return (
    <menu.DropdownMenuItem onSelect={item.onSelect} className={danger}>
      {item.icon}
      {item.label}
    </menu.DropdownMenuItem>
  );
}

/**
 * More actions (docs/08-design-system.md §6): what a page offers beside its main button. The menu's
 * code comes when the pointer or the focus reaches the button. The serious ones always stand
 * last, whatever the caller's order; each opens a `Question`, never acts by itself. A page with
 * nothing to offer draws no button.
 */
export function MoreMenu({
  label,
  items,
  failed,
  linkAs = 'a',
  buttonRef,
  pending = false,
}: {
  /** The button's name: "More actions for SO-1184". */
  label: string;
  items: readonly MoreItem[];
  /** The sentence for a menu that could not be fetched. */
  failed: string;
  /** The app's own link, for the items that open a page. */
  linkAs?: ElementType<ComponentProps<'a'>>;
  /** The button, for a question's `returnFocusTo`: the item that opened it has gone by then. */
  buttonRef?: Ref<HTMLButtonElement>;
  /** What an item opens is on its way: the button waits, and the menu stays shut. */
  pending?: boolean;
}) {
  if (items.length === 0) return null;
  const serious = items.filter((item) => item.serious === true);
  const others = items.filter((item) => item.serious !== true);
  return (
    <DeferredMenu
      modal={false}
      failed={failed}
      pending={pending}
      trigger={
        <Button ref={buttonRef} variant="secondary" size="icon" aria-label={label} title={label}>
          <MoreIcon aria-hidden />
        </Button>
      }
    >
      {(menu) => (
        <>
          {others.map((item) => (
            <Item key={item.id} item={item} menu={menu} linkAs={linkAs} />
          ))}
          {others.length > 0 && serious.length > 0 ? <menu.DropdownMenuSeparator /> : null}
          {serious.map((item) => (
            <Item key={item.id} item={item} menu={menu} linkAs={linkAs} />
          ))}
        </>
      )}
    </DeferredMenu>
  );
}
