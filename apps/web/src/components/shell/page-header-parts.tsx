'use client';

import { BackIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useShellMenu, type ShellMenu } from './shell-menu';
import { settingsLineAt, tabsAt } from './staff-menu';

// What the page's header knows from where the page stands (docs/08-design-system.md §5): the way
// back to the settings, and the tabs of an entry's screens. Read in the browser from the menu the
// layout handed over, since a page is drawn on either side.

/** What the page keeps free at its foot for the bar of buttons (`globals.css`). */
const BAR_ROOM = '--page-bar-room';

/**
 * Stands in the bar of buttons and says how tall it is, which on a phone is one button or two under
 * one another, so that the page ends above it and the keyboard's place stays in sight (WCAG 2.4.11).
 */
export function BarRoom() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const bar = mark.current?.parentElement;
    if (bar == null) return undefined;
    const page = document.documentElement.style;
    const watch = new ResizeObserver(() => {
      page.setProperty(BAR_ROOM, `${String(bar.offsetHeight)}px`);
    });
    watch.observe(bar);
    return () => {
      watch.disconnect();
      page.removeProperty(BAR_ROOM);
    };
  }, []);
  return <span ref={mark} hidden />;
}

/** The page a person came from, by its name: "Orders". */
export interface PageBack {
  href: Route;
  label: string;
}

function BackLink({ href, label, className = '' }: PageBack & { className?: string }) {
  return (
    <Link
      href={href}
      // On a phone it is 44 px high to press and stands as near the title as on a wide screen: what
      // is over its words reaches into the page's margin and the space above the title.
      className={`text-text-muted hover:text-text text-body-dense max-md:min-h-control-phone relative -ml-1 inline-flex items-center gap-1 self-start max-md:-mt-4 max-md:-mb-3 ${className}`}
    >
      <BackIcon aria-hidden className="size-4 shrink-0" />
      {label}
    </Link>
  );
}

/**
 * The way back, above the title: the page's own, or on a setting's first page the settings, where
 * their list does not stand beside it.
 */
export function HeaderBack({ back }: { back?: PageBack | undefined }) {
  const shell = useShellMenu();
  if (back !== undefined) return <BackLink {...back} />;
  return shell === undefined ? null : <BackToSettings shell={shell} />;
}

function BackToSettings({ shell }: { shell: ShellMenu }) {
  const t = useTranslations('shell.menu');
  const pathname = usePathname();
  const line = settingsLineAt(pathname, shell.settings);
  if (line?.screens.some((screen) => screen.href === pathname) !== true) return null;
  return <BackLink href="/settings" label={t('settings')} className="2xl:hidden" />;
}

/** The screens beside this one, for an entry or a setting that holds two or more. */
export function HeaderTabs() {
  const shell = useShellMenu();
  return shell === undefined ? null : <TabsOfEntry shell={shell} />;
}

function TabsOfEntry({ shell }: { shell: ShellMenu }) {
  const t = useTranslations('shell');
  const nav = useTranslations('nav');
  const pathname = usePathname();
  const tabs = tabsAt(pathname, shell.menu, shell.settings);
  if (tabs === undefined) return null;
  const name = tabs.of === undefined ? tabs.name : t(`menu.${tabs.of}`);
  return (
    <PageTabs label={t('pageTabs', { name })}>
      {tabs.screens.map((screen) => (
        <PageTab key={screen.id} current={screen.href === pathname} asChild>
          <Link href={screen.href}>{nav(screen.label)}</Link>
        </PageTab>
      ))}
    </PageTabs>
  );
}
