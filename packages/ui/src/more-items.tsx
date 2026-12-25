'use client';

import type { ComponentProps, ElementType, ReactNode } from 'react';
import type { DropdownMenuParts } from './deferred-menu';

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
 * The items of a More menu, drawn with the menu's own parts, the serious ones last under a line.
 * `MoreMenu` draws them; a page whose list is long fetches it together with the menu
 * (`DeferredMenu`'s `load`) and draws it by this.
 */
export function MoreItems({
  menu,
  items,
  linkAs,
}: {
  menu: DropdownMenuParts;
  items: readonly MoreItem[];
  /** The app's own link, for the items that open a page. */
  linkAs: ElementType<ComponentProps<'a'>>;
}) {
  const serious = items.filter((item) => item.serious === true);
  const others = items.filter((item) => item.serious !== true);
  return (
    <>
      {others.map((item) => (
        <Item key={item.id} item={item} menu={menu} linkAs={linkAs} />
      ))}
      {others.length > 0 && serious.length > 0 ? <menu.DropdownMenuSeparator /> : null}
      {serious.map((item) => (
        <Item key={item.id} item={item} menu={menu} linkAs={linkAs} />
      ))}
    </>
  );
}
