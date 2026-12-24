'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Ref } from 'react';
import type en from '../../../messages/en.json';
import { entryIconId, MenuIcon } from './menu-icon';
import { ShellIcon } from './shell-icon';
import { markedEntry, type StaffMenu, type StaffMenuEntry } from './staff-menu';

type PhoneBarKey = keyof (typeof en)['shell']['phoneBar'];

/**
 * One place of the bar. It is as wide as its own word and an equal share of what is left: with five
 * places of one width, Customers and Converting would touch on a phone of 320 px.
 */
const place =
  'text-text-muted aria-[current=page]:text-accent-text flex min-w-0 flex-auto flex-col items-center justify-center gap-0.5 font-medium focus-visible:-outline-offset-2 [&_svg]:size-5 [&_svg]:shrink-0';

/** One word at the caption's size, which stops growing where a fifth of a small phone is full. */
const word = 'text-caption leading-tight text-[length:min(var(--font-caption-size),3.75vw)]';

/**
 * The bar at a phone's foot (docs/08-design-system.md §5): Home, the first of the person's daily
 * screens, and Menu, under the thumb. The current one is marked by its colour and by a line above
 * it. The page and its own bar of actions end above this one.
 */
export function PhoneBar({
  menu,
  iconSprite,
  menuOpen,
  menuButton,
  onMenu,
}: {
  menu: StaffMenu;
  iconSprite: string;
  menuOpen: boolean;
  /** The Menu button, where the focus goes back to when the menu closes. */
  menuButton: Ref<HTMLButtonElement>;
  onMenu: () => void;
}) {
  const t = useTranslations('shell');
  const words = useTranslations('shell.phoneBar');
  const marked = markedEntry(usePathname(), menu);
  const screen = (entry: StaffMenuEntry) => (
    <Link
      key={entry.key}
      href={entry.href}
      aria-current={entry.key === marked ? 'page' : undefined}
      className={`${place} aria-[current=page]:border-accent border-t-2 border-transparent`}
    >
      <MenuIcon sprite={iconSprite} id={entryIconId(entry.key)} />
      {/* `staffMenu()` hands over Home and pins, and a test holds a word for each of them. */}
      <span className={word}>{words(entry.key as PhoneBarKey)}</span>
    </Link>
  );
  return (
    <nav
      aria-label={t('phoneBarLabel')}
      className="bg-surface border-border h-phone-bar fixed inset-x-0 bottom-0 z-30 flex border-t md:hidden"
    >
      {/* Below them is the part of the screen a phone keeps for its own gestures. */}
      <div className="flex h-(--phone-bar-height) min-w-0 flex-1">
        {[menu.home, ...menu.bar].map(screen)}
        <button
          ref={menuButton}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          onClick={onMenu}
          className={`${place} border-t-2 border-transparent`}
        >
          <ShellIcon name="menu" />
          <span className={word}>{words('menu')}</span>
        </button>
      </div>
    </nav>
  );
}
