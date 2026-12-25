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
 * The bar at a phone's foot (docs/08-design-system.md §5): Home, the first of the person's daily
 * screens, and Menu, under the thumb. The current one is marked by its colour and by a line above
 * it. The page and its own bar of actions end above this one. How a place looks is in `globals.css`,
 * so that no page carries it as a script.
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
      data-phone-place
    >
      <MenuIcon sprite={iconSprite} id={entryIconId(entry.key)} />
      {/* `staffMenu()` hands over Home and pins, and a test holds a word for each of them. */}
      <span>{words(entry.key as PhoneBarKey)}</span>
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
          data-phone-place
        >
          <ShellIcon name="menu" />
          <span>{words('menu')}</span>
        </button>
      </div>
    </nav>
  );
}
