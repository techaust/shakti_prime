'use client';

import { cn } from '@shakti/ui';
import { OpenIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { MenuAreaKey } from '../../menu';
import { areaIconId, entryIconId, MenuIcon } from './menu-icon';
import { areaToOpen, markedEntry, type StaffMenu, type StaffMenuEntry } from './staff-menu';

const row = cn(
  'text-text-muted hover:bg-highlight hover:text-text flex h-8.5 w-full shrink-0 items-center gap-2.5 rounded-md px-2 text-left font-medium max-md:h-control-phone',
  'transition-colors duration-(--motion-fast) ease-out focus-visible:-outline-offset-2',
  '[&_svg]:size-4.5 [&_svg]:shrink-0',
  // The open page: the page's own white on the ground, with a line round it that can be seen in
  // both themes, and its icon in the accent.
  'aria-[current=page]:bg-surface aria-[current=page]:text-text aria-[current=page]:border-border-strong border border-transparent',
  'aria-[current=page]:[&_svg]:text-accent-text',
);

/**
 * The menu (docs/08-design-system.md §5): Home and the person's daily screens, then the areas with
 * one open at a time, Reports, and the settings at the foot. A role with few screens has one list.
 * The same menu stands at the side of a wide screen and in a phone's sheet.
 *
 * It keeps its place: the area of the page is open when the menu is first drawn, with its line in
 * sight, and following a link moves nothing. Folded to icons, each name shows at the pointer and at
 * the keyboard's focus (`side-names.tsx`), and an area opens the menu at that area.
 */
export function SideMenu({
  menu,
  iconSprite,
  collapsed = false,
  onExpand,
  onNavigate,
}: {
  menu: StaffMenu;
  /** The versioned address of the menu's icon sprite, from `menuIconsHref()`. */
  iconSprite: string;
  collapsed?: boolean;
  /** Unfolds the menu, when an area is pressed while only icons show. */
  onExpand?: () => void;
  /** Called after a link is followed, so the phone's sheet can close. */
  onNavigate?: () => void;
}) {
  const t = useTranslations('shell');
  const names = useTranslations('shell.menu');
  const areas = useTranslations('shell.menuAreas');
  const ids = useId();
  const marked = markedEntry(usePathname(), menu);
  // A pinned screen marks its pin; the area that holds it as well is left alone.
  const pinned = menu.lines.some((line) => line.key === marked);
  const [open, setOpen] = useState<MenuAreaKey | undefined>(() => areaToOpen(marked, menu));
  const list = useRef<HTMLDivElement>(null);

  // Once, when the menu is first drawn: its own scroll moves until the open page's line shows.
  useEffect(() => {
    const line = list.current?.querySelector('[aria-current="page"]');
    if (!line || list.current === null) return;
    const [box, at] = [list.current.getBoundingClientRect(), line.getBoundingClientRect()];
    if (at.bottom > box.bottom) list.current.scrollTop += at.bottom - box.bottom + at.height;
  }, []);

  const entry = (item: StaffMenuEntry, icon = true) => (
    <Link
      href={item.href}
      aria-current={item.key === marked ? 'page' : undefined}
      data-name={collapsed ? names(item.key) : undefined}
      onClick={() => {
        onNavigate?.();
      }}
      className={cn(row, !icon && 'h-7.5 font-normal', collapsed && 'justify-center px-0')}
    >
      {icon ? <MenuIcon sprite={iconSprite} id={entryIconId(item.key)} /> : null}
      <span className={cn('truncate', collapsed && 'sr-only')}>{names(item.key)}</span>
    </Link>
  );

  const heading: ReactNode = collapsed ? (
    <span aria-hidden className="bg-border mx-2 my-2 h-px shrink-0" />
  ) : (
    <h2 className="text-text-subtle text-caption px-2 pt-3.5 pb-1 font-medium">{t('allWork')}</h2>
  );

  return (
    <nav aria-label={t('mainMenu')} className="flex min-h-0 flex-1 flex-col max-md:flex-none">
      <div
        ref={list}
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-1 [scrollbar-width:thin] max-md:overflow-visible"
      >
        <ul className="flex flex-col gap-0.5">
          <li>{entry(menu.home)}</li>
          {menu.lines.map((line) => (
            <li key={line.key}>{entry(line)}</li>
          ))}
          {menu.areas.length > 0 || menu.reports === undefined ? null : (
            <li>{entry(menu.reports)}</li>
          )}
        </ul>
        {menu.areas.length === 0 ? null : (
          <>
            {heading}
            <ul className="flex flex-col gap-0.5">
              {menu.areas.map((area) => {
                const shown = !collapsed && open === area.key;
                const here = !pinned && area.entries.some((item) => item.key === marked);
                const listId = `${ids}-${area.key}`;
                return (
                  <li key={area.key}>
                    <button
                      type="button"
                      aria-expanded={shown}
                      aria-controls={shown ? listId : undefined}
                      // The open page is in here, while the area is shut.
                      aria-current={here && !shown ? 'true' : undefined}
                      data-name={collapsed ? areas(area.key) : undefined}
                      onClick={() => {
                        setOpen(shown ? undefined : area.key);
                        if (collapsed) onExpand?.();
                      }}
                      className={cn(
                        row,
                        'aria-[current=true]:text-text aria-[current=true]:[&_svg]:text-accent-text',
                        collapsed && 'justify-center px-0',
                      )}
                    >
                      <MenuIcon sprite={iconSprite} id={areaIconId(area.key)} />
                      <span className={cn('flex-1 truncate', collapsed && 'sr-only')}>
                        {areas(area.key)}
                      </span>
                      {collapsed ? null : (
                        <OpenIcon
                          aria-hidden
                          className={cn(
                            'size-4! transition-transform duration-(--motion-fast) ease-out',
                            shown && 'rotate-90',
                          )}
                        />
                      )}
                    </button>
                    {shown ? (
                      <ul
                        id={listId}
                        className="border-border mt-0.5 mb-1 ml-4 flex flex-col gap-0.5 border-l pl-2"
                      >
                        {area.entries.map((item) => (
                          <li key={item.key}>{entry(item, false)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
              {menu.reports === undefined ? null : <li>{entry(menu.reports)}</li>}
            </ul>
          </>
        )}
      </div>
      {/* Beside the scroll, so that it is in sight on a low screen too. */}
      {menu.settings === undefined ? null : (
        <ul className="px-2.5 pt-1 max-md:pt-2">
          <li>{entry(menu.settings)}</li>
        </ul>
      )}
    </nav>
  );
}
