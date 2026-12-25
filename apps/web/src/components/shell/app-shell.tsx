'use client';

import { Button, cn, Toaster, usePaletteShortcut } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { SearchReach } from '../../screens/palette';
import { DeferredScreenPop } from '../calls/deferred-screen-pop';
import type { ScreenPopSettings } from '../calls/screen-pop';
import { HelpButton } from '../help/help-button';
import { openHelp } from '../help/open-help';
import { NotificationBell } from '../notifications/notification-bell';
import { CountBadge } from './count-badge';
import { DeferredCompanySwitcher, DeferredProfileMenu, type ShellPerson } from './deferred-menus';
import { SpriteLogo } from './menu-icon';
import type { CompanyOption } from './menu-triggers';
import type { ShellNavEntry } from './nav-entry';
import { OtherTabCompany } from './other-tab-company';
import { PhoneBar } from './phone-bar';
import { SettingsBeside } from './settings-beside';
import { ShellIcon, ShellIconSprite } from './shell-icon';
import { ShellMenuProvider } from './shell-menu';
import { preload, useShellPart } from './shell-part';
import { SideMenu } from './side-menu';
import { SideNames } from './side-names';
import { rememberSidebar } from './sidebar-state';
import { markedEntry, type ShellSettings, type StaffMenu } from './staff-menu';

const noSubscribe = () => () => undefined;

/**
 * The ⌘K palette (cmdk, its dialog and the search) is not part of a screen's first load: it is
 * fetched when first opened, and a pointer over the search button or focus on it starts the
 * download a moment earlier. The shortcut itself is always listening.
 */
const loadPalette = () => import('./shell-palette').then((m) => m.ShellPalette);
const preloadPalette = preload(loadPalette);

/** The phone menu's sheet, likewise fetched when the menu is first opened. */
const loadPhoneMenu = () => import('./phone-menu').then((m) => m.PhoneMenu);

/** ⌘K on a Mac, Ctrl K elsewhere; the server draws Ctrl K and the browser corrects it. */
function useIsMac(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.userAgent),
    () => false,
  );
}

/** The way home: the approved logo, or its mark alone while the menu is folded. */
function Brand({ collapsed, iconSprite }: { collapsed: boolean; iconSprite: string }) {
  const app = useTranslations('app');
  return (
    <Link
      href="/home"
      className={cn(
        // It reaches the edges of the screen, so the focus ring stands inside it.
        'h-topbar mb-1 flex shrink-0 items-center px-4.5 focus-visible:-outline-offset-2',
        collapsed && 'justify-center px-0',
      )}
    >
      <SpriteLogo sprite={iconSprite} label={app('name')} mark={collapsed} />
    </Link>
  );
}

/** A way of the shell's that is open, marked as the menu marks its lines. */
const barLink =
  'aria-[current=page]:bg-surface aria-[current=page]:border aria-[current=page]:border-border-strong aria-[current=page]:[&_svg]:text-accent-text';

/** The Agent Inbox in the top bar, with how many items wait (99+ beyond 99). */
function InboxLink({ count, current }: { count: number | null; current: boolean }) {
  const t = useTranslations('shell');
  const label =
    count === null ? t('inbox') : count >= 100 ? t('inboxMoreLabel') : t('inboxWaiting', { count });
  return (
    <Button asChild variant="ghost" size="icon" className={cn('relative', barLink)}>
      <Link
        href="/inbox"
        aria-current={current ? 'page' : undefined}
        aria-label={label}
        title={label}
      >
        <ShellIcon name="inbox" />
        {count === null || count === 0 ? null : (
          <CountBadge>{count >= 100 ? t('inboxMore') : String(count)}</CountBadge>
        )}
      </Link>
    </Button>
  );
}

/** Talk to Shakti, for whoever may use the voice; in the phone's sheet it stands with its words. */
function TalkLink({
  href,
  current,
  onNavigate,
}: {
  href: Route;
  current: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations('shell');
  if (onNavigate !== undefined) {
    return (
      <Button asChild variant="ghost" className={cn(sheetRow, barLink)}>
        <Link href={href} aria-current={current ? 'page' : undefined} onClick={onNavigate}>
          <ShellIcon name="talk" />
          {t('talk')}
        </Link>
      </Button>
    );
  }
  return (
    <Button asChild variant="ghost" size="icon" className={cn('max-md:hidden', barLink)}>
      <Link
        href={href}
        aria-current={current ? 'page' : undefined}
        aria-label={t('talk')}
        title={t('talk')}
      >
        <ShellIcon name="talk" />
      </Link>
    </Button>
  );
}

/** A line under the menu, at the foot of the side and in the phone's sheet: its words stand under the menu's. */
const sheetRow = cn(
  'text-text-muted w-full justify-start gap-2.5 px-2.25 [&_svg]:size-4.5 [&>span]:gap-2.5',
);

/**
 * The BOS app shell (docs/08-design-system.md §5): on the tinted ground, the menu at the left with
 * the person at its foot, and the top bar with the company, the search box, Talk to Shakti, the
 * Agent Inbox, the notices and Help; the page lies on white. The menu folds to icons and remembers
 * it on this device. Under `md` the bar at the foot holds the day's screens and opens the whole
 * menu as a sheet. Everything shown is decided on the server, from the principal's grants.
 */
export function AppShell({
  person,
  companies,
  activeCompany,
  menu,
  settings,
  talk,
  nav,
  iconSprite,
  actionIds,
  reach,
  sidebarCollapsed,
  inboxCount,
  noticeCount,
  pushKey,
  screenPop,
  children,
}: {
  person: ShellPerson;
  companies: readonly CompanyOption[];
  activeCompany: number | undefined;
  /** The menu the principal's grants open, from `staffMenu()`. */
  menu: StaffMenu;
  /** The settings they open, with their names, from `staffSettings()`. */
  settings: ShellSettings;
  /** Where Talk to Shakti is, for a person who may use the voice. */
  talk: Route | undefined;
  /** The screens they open, for the search box, from `shellNav()`. */
  nav: readonly ShellNavEntry[];
  /** The versioned address of the menu's icon sprite, from `menuIconsHref()`. */
  iconSprite: string;
  /** The ids of the palette actions the principal's grants allow, from `visibleActions()`. */
  actionIds: readonly string[];
  /** What the palette finds for this person besides pages, from `searchReach()`. */
  reach: SearchReach;
  sidebarCollapsed: boolean;
  /**
   * The open items of the caller's Agent Inbox, up to 100; null when the count could not be read,
   * undefined for someone with no inbox (no `agents.inbox.act`).
   */
  inboxCount?: number | null | undefined;
  /** The caller's unread notices, up to 100; null when the count could not be read. */
  noticeCount: number | null;
  /** The app's public key for alerts (`VAPID_PUBLIC_KEY`); null when alerts are not set up. */
  pushKey: string | null;
  /** For a person who places calls, what the screen-pop needs; undefined for everyone else. */
  screenPop?: ScreenPopSettings | undefined;
  children: ReactNode;
}) {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const isMac = useIsMac();

  const [collapsed, setCollapsed] = useState(sidebarCollapsed);
  const [menuPath, setMenuPath] = useState(pathname);
  const [menuButton, setMenuButton] = useState<HTMLButtonElement | null>(null);
  const sheet = useShellPart('menu', loadPhoneMenu);
  const palette = useShellPart('search', loadPalette);
  const shellMenu = useMemo(() => ({ menu, settings }), [menu, settings]);
  const inView = companies.filter(
    (c) => activeCompany === undefined || c.entityId === activeCompany,
  );

  const at = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // The person's own screens hang on their button, where no line of the menu holds them.
  const own =
    markedEntry(pathname, menu) === 'myWork' ||
    at('/settings/profile') ||
    at('/settings/notifications');

  // A followed link closes the phone menu, including the browser's back and forward buttons.
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    sheet.setOpen(false);
  }

  const togglePalette = () => {
    if (palette.open) palette.setOpen(false);
    else palette.show();
  };
  usePaletteShortcut(togglePalette);

  function fold(next: boolean) {
    setCollapsed(next);
    rememberSidebar(next);
  }
  const closeSheet = () => {
    sheet.setOpen(false);
  };

  return (
    <ShellIconSprite value={iconSprite}>
      <div data-shell className="bg-ground flex min-h-dvh">
        <a
          href="#main-content"
          className="bg-surface text-text border-border-strong shadow-1 sr-only z-50 rounded-md border focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:px-3 focus:py-2"
        >
          {t('skipToContent')}
        </a>

        <SideNames
          on={collapsed}
          className={cn(
            'sticky top-0 z-40 hidden h-dvh shrink-0 flex-col md:flex',
            'transition-[width] duration-(--motion-panel) ease-out',
            collapsed ? 'w-sidebar-collapsed' : 'w-sidebar',
          )}
        >
          <Brand collapsed={collapsed} iconSprite={iconSprite} />
          <SideMenu
            menu={menu}
            iconSprite={iconSprite}
            collapsed={collapsed}
            onExpand={() => {
              fold(false);
            }}
          />
          <div className="flex flex-col gap-0.5 px-2.5 pb-3">
            <Button
              variant="ghost"
              aria-expanded={!collapsed}
              aria-label={collapsed ? t('expand') : undefined}
              data-name={collapsed ? t('expand') : undefined}
              onClick={() => {
                fold(!collapsed);
              }}
              className={cn(sheetRow, 'h-8.5', collapsed && 'justify-center px-0')}
            >
              <ShellIcon name={collapsed ? 'unfold' : 'fold'} />
              {collapsed ? null : t('collapse')}
            </Button>
            <DeferredProfileMenu
              person={person}
              companies={inView}
              current={own}
              collapsed={collapsed}
            />
          </div>
        </SideNames>

        <div className="max-md:pb-phone-bar flex min-w-0 flex-1 flex-col">
          <header className="bg-ground h-topbar @container sticky top-0 z-30 flex shrink-0 items-center gap-2 pr-4 pl-1 max-md:gap-0.5 max-md:px-2">
            <DeferredCompanySwitcher companies={companies} active={activeCompany} />

            <Button
              variant="secondary"
              aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
              onClick={togglePalette}
              onPointerEnter={preloadPalette}
              onFocus={preloadPalette}
              className="text-text-muted border-border max-md:size-control-phone @container h-8.5 max-w-110 min-w-0 flex-1 justify-start overflow-hidden px-2.5 font-normal max-md:ml-auto max-md:flex-initial max-md:justify-center max-md:border-0 max-md:bg-transparent md:[&>span]:w-full"
            >
              <ShellIcon name="search" />
              {/* The button's name is its own words (WCAG 2.5.3), kept for screen readers on a phone
                and where the box has no room for a word of them. */}
              <span className="flex-1 truncate text-left opacity-0 @min-[8rem]:opacity-100 max-md:sr-only">
                {t('search')}
              </span>
              {/* aria-keyshortcuts names the shortcut, so the key itself is left out of the name. */}
              <kbd
                aria-hidden
                className="border-border text-text-muted text-caption hidden rounded-sm border px-1.5 font-sans @3xs:block max-md:hidden"
              >
                {isMac ? t('shortcutMac') : t('shortcutOther')}
              </kbd>
            </Button>

            <div className="flex min-w-0 items-center gap-2 max-md:gap-0.5 md:ml-auto max-md:[&_a]:min-w-0 max-md:[&_a]:shrink max-md:[&_button]:min-w-0 max-md:[&_button]:shrink [&_a_svg]:size-4.5 [&_a_svg]:text-text-muted [&_button_svg]:size-4.5 [&_button_svg]:text-text-muted">
              {talk === undefined ? null : <TalkLink href={talk} current={at(talk)} />}
              {inboxCount === undefined ? null : (
                <InboxLink count={inboxCount} current={at('/inbox')} />
              )}
              <NotificationBell initial={noticeCount} pushKey={pushKey} />
              {/* HP1: the help of this screen, its feedback form and the role's guide. */}
              <HelpButton />
            </div>
          </header>

          {companies.length > 1 ? (
            <OtherTabCompany companies={companies} shown={activeCompany} />
          ) : null}

          <main
            id="main-content"
            tabIndex={-1}
            className="bg-surface border-border flex-1 border-t px-4 pt-4 pb-6 focus:outline-none md:rounded-tl-lg md:border-l md:px-7 md:pt-5.5 md:pb-14"
          >
            <ShellMenuProvider value={shellMenu}>
              <SettingsBeside settings={settings}>{children}</SettingsBeside>
            </ShellMenuProvider>
          </main>
        </div>

        <PhoneBar
          menu={menu}
          iconSprite={iconSprite}
          menuOpen={sheet.open}
          menuButton={setMenuButton}
          onMenu={sheet.show}
        />
        {sheet.draw({
          open: sheet.open,
          onOpenChange: sheet.setOpen,
          title: t('phoneBar.menu'),
          closeLabel: t('closeMenu'),
          returnFocusTo: () => [menuButton],
          children: (
            <>
              <SideMenu menu={menu} iconSprite={iconSprite} onNavigate={closeSheet} />
              <div className="border-border mx-2.5 mt-1 flex flex-col gap-0.5 border-t pt-2">
                {talk === undefined ? null : (
                  <TalkLink href={talk} current={at(talk)} onNavigate={closeSheet} />
                )}
                <Button
                  variant="ghost"
                  className={sheetRow}
                  onClick={() => {
                    closeSheet();
                    openHelp(menuButton);
                  }}
                >
                  <ShellIcon name="help" />
                  {t('helpForScreen')}
                </Button>
                <DeferredProfileMenu
                  person={person}
                  companies={inView}
                  current={own}
                  onNavigate={closeSheet}
                />
              </div>
            </>
          ),
        })}

        {palette.draw({
          open: palette.open,
          onOpenChange: palette.setOpen,
          nav,
          iconSprite,
          actionIds,
          reach,
        })}
        {/* The screen-pop of a person who places calls (T4), loaded once the page has come to life. */}
        {screenPop === undefined ? null : (
          <DeferredScreenPop settings={screenPop} companies={companies} />
        )}
        <Toaster
          label={t('notifications')}
          theme={resolvedTheme === 'dark' ? 'dark' : resolvedTheme === 'light' ? 'light' : 'system'}
        />
      </div>
    </ShellIconSprite>
  );
}
