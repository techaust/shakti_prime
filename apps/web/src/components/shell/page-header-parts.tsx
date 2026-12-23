'use client';

import { BackIcon } from '@shakti/ui/icons';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useShellMenu, type ShellMenu } from './shell-menu';
import { settingsLineAt, tabsAt } from './staff-menu';

// What the page's header knows from where the page stands (docs/08-design-system.md §5): the way
// back to the settings, and the tabs of an entry's screens. Read in the browser from the menu the
// layout handed over, since a page is drawn on either side.

/** The page a person came from, by its name: "Orders". */
export interface PageBack {
  href: Route;
  label: string;
}

function BackLink({ href, label, className = '' }: PageBack & { className?: string }) {
  return (
    <Link
      href={href}
      className={`text-text-muted hover:text-text text-body-dense max-md:min-h-control-phone -ml-1 inline-flex items-center gap-1 self-start ${className}`}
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
  return <BackLink href="/settings" label={t('settings')} className="xl:hidden" />;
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

/** What a page offers beside its buttons, under More: the kit's menu with the app's own link. */
export interface PageMore {
  /** The button's name: "More actions for SO-1184". */
  label: string;
  items: readonly MoreItem[];
}

export function HeaderMore({ more }: { more: PageMore }) {
  const t = useTranslations('shell');
  return (
    <MoreMenu
      label={more.label}
      items={more.items}
      failed={t('moreFailed')}
      linkAs={Link as NonNullable<Parameters<typeof MoreMenu>[0]['linkAs']>}
    />
  );
}
