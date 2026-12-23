'use client';

import type { Theme } from '@shakti/contracts';
import { Button, cn, Toaster, usePaletteShortcut } from '@shakti/ui';
import { Inbox, Menu, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  useCallback,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from 'react';
import type { NotificationBell as NotificationBellType } from '../notifications/notification-bell';
import { DeferredScreenPop } from '../calls/deferred-screen-pop';
import { HelpButton } from '../help/help-button';
import type { ScreenPopSettings } from '../calls/screen-pop';
import { DeferredCompanySwitcher, DeferredProfileMenu } from './deferred-menus';
import type { CompanyOption } from './menu-triggers';
import type { SearchReach } from '../../screens/palette';
import type { ShellNavEntry } from './nav-entry';
import { PartBoundary, ShellPart } from './shell-part';
import { rememberSidebar } from './sidebar-state';
import { SidebarNav } from './sidebar-nav';

type BellProps = Parameters<typeof NotificationBellType>[0];

const noSubscribe = () => () => undefined;

/**
 * The ⌘K palette (cmdk, its dialog and the search) is not part of a screen's first load: it is
 * fetched when first opened, and a pointer over the search button or focus on it starts the
 * download a moment earlier. The shortcut itself is always listening.
 */
const loadPalette = () => import('./shell-palette').then((m) => m.ShellPalette);

function preloadPalette(): void {
  loadPalette().catch(() => undefined);
}

/** The phone menu's sheet, likewise fetched when the menu is first opened. */
const loadPhoneMenu = () => import('./phone-menu').then((m) => m.PhoneMenu);

/**
 * The bell and its count are drawn by the server with the page, and their code (the polling of
 * the count, the link of each notice) loads beside the page rather than in its first load. Until
 * it has loaded on a page drawn in the browser, a box of the bell's size keeps the top bar still.
 */
const loadBell = () => import('../notifications/notification-bell').then((m) => m.NotificationBell);
const bellBox = <span aria-hidden className="size-control max-md:size-control-phone shrink-0" />;
const NotificationBell = dynamic(loadBell, { loading: () => bellBox });

/** ⌘K on a Mac, Ctrl K elsewhere; the server draws Ctrl K and the browser corrects it. */
function useIsMac(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => /Mac|iPhone|iPad/.test(navigator.userAgent),
    () => false,
  );
}

function Brand({ collapsed }: { collapsed: boolean }) {
  const app = useTranslations('app');
  const name = app('name');
  return (
    <Link
      href="/home"
      className={cn(
        'text-text flex h-topbar shrink-0 items-center gap-2 px-4 font-semibold',
        collapsed && 'justify-center px-0',
      )}
    >
      <span
        aria-hidden
        className="bg-accent text-accent-fg inline-flex size-6 shrink-0 items-center justify-center rounded-md text-xs"
      >
        {name.charAt(0)}
      </span>
      <span className={cn('truncate', collapsed && 'sr-only')}>{name}</span>
    </Link>
  );
}

/** The Agent Inbox in the top bar, with how many items wait (99+ beyond 99). */
function InboxLink({ count }: { count: number | null }) {
  const t = useTranslations('shell');
  const label =
    count === null ? t('inbox') : count >= 100 ? t('inboxMoreLabel') : t('inboxWaiting', { count });
  return (
    <Button asChild variant="ghost" size="icon" className="relative">
      <Link href="/inbox" aria-label={label} title={label}>
        <Inbox aria-hidden />
        {count === null || count === 0 ? null : (
          // data-dynamic: the count moves as suggestions arrive, so screenshots mask it.
          <span
            aria-hidden
            data-dynamic
            className="bg-accent text-accent-fg absolute top-1 right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-xs leading-none font-medium"
          >
            {count >= 100 ? t('inboxMore') : count}
          </span>
        )}
      </Link>
    </Button>
  );
}

/**
 * The BOS app shell (docs/08-design-system.md §5): a 240 px sidebar that collapses to 56 px icons and remembers
 * the choice on this device, a 48 px top bar with the company switcher, the ⌘K palette, Help, the
 * notification bell, the Agent Inbox and the profile menu, and the page below. Under `md` the sidebar opens as a sheet from the top bar.
 * Everything shown is decided on the server: the screens come from the principal's grants.
 */
export function AppShell({
  user,
  companies,
  activeCompany,
  nav,
  iconSprite,
  actionIds,
  reach,
  theme,
  sidebarCollapsed,
  inboxCount,
  noticeCount,
  pushKey,
  screenPop,
  children,
}: {
  user: { name: string; role: string };
  companies: readonly CompanyOption[];
  activeCompany: number | undefined;
  /** The menu entries the principal's grants open, from `shellNav()`. */
  nav: readonly ShellNavEntry[];
  /** The versioned address of the menu's icon sprite, from `menuIconsHref()`. */
  iconSprite: string;
  /** The ids of the palette actions the principal's grants allow, from `visibleActions()`. */
  actionIds: readonly string[];
  /** What the palette finds for this person besides pages, from `searchReach()`. */
  reach: SearchReach;
  theme: Theme;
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
  const [menuOpen, setMenuOpen] = useState(false);
  // Mounted from the first opening on, so the menu then behaves like any sheet.
  const [menuWanted, setMenuWanted] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Mounted from the first opening on, so the palette keeps its state like any dialog.
  const [paletteWanted, setPaletteWanted] = useState(false);
  // `dynamic()` remembers a failed fetch, so trying again puts the fetched bell in its place.
  const [Bell, setBell] = useState<ComponentType<BellProps>>(() => NotificationBell);

  // A followed link closes the phone menu, including the browser's back and forward buttons.
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  const togglePalette = useCallback(() => {
    setPaletteWanted(true);
    setPaletteOpen((open) => !open);
  }, []);
  usePaletteShortcut(togglePalette);

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    rememberSidebar(next);
  }

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main-content"
        className="bg-surface text-text border-border-strong shadow-1 sr-only z-50 rounded-md border px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('skipToContent')}
      </a>

      <aside
        className={cn(
          'bg-surface-2 border-border sticky top-0 hidden h-dvh shrink-0 flex-col border-r md:flex',
          'transition-[width] duration-(--motion-panel) ease-out',
          collapsed ? 'w-sidebar-collapsed' : 'w-sidebar',
        )}
      >
        <Brand collapsed={collapsed} />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-2">
          <SidebarNav items={nav} iconSprite={iconSprite} collapsed={collapsed} />
        </div>
        <div className={cn('border-border border-t p-2', collapsed && 'flex justify-center')}>
          <Button
            variant="ghost"
            size={collapsed ? 'icon' : 'sm'}
            aria-expanded={!collapsed}
            aria-label={collapsed ? t('expand') : undefined}
            title={collapsed ? t('expand') : undefined}
            onClick={toggleSidebar}
            className={cn('text-text-muted', !collapsed && 'w-full justify-start px-2')}
          >
            {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />}
            {collapsed ? null : t('collapse')}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-bg border-border sticky top-0 z-30 flex h-topbar shrink-0 items-center gap-2 border-b px-4 md:px-6">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('openMenu')}
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuWanted(true);
              setMenuOpen(true);
            }}
            className="-ml-2 md:hidden"
          >
            <Menu aria-hidden />
          </Button>
          {menuWanted ? (
            <ShellPart
              name="menu"
              load={loadPhoneMenu}
              props={{
                open: menuOpen,
                onOpenChange: setMenuOpen,
                title: t('mainMenu'),
                closeLabel: t('closeMenu'),
                children: (
                  <>
                    <Brand collapsed={false} />
                    <SidebarNav
                      items={nav}
                      iconSprite={iconSprite}
                      onNavigate={() => {
                        setMenuOpen(false);
                      }}
                    />
                  </>
                ),
              }}
            />
          ) : null}

          <DeferredCompanySwitcher companies={companies} active={activeCompany} />

          <div className="flex min-w-0 flex-1 justify-end md:justify-center">
            <Button
              variant="secondary"
              aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
              onClick={togglePalette}
              onPointerEnter={preloadPalette}
              onFocus={preloadPalette}
              className="text-text-muted h-8 w-full max-w-72 justify-start gap-2 px-2.5 font-normal max-md:size-control-phone max-md:w-auto max-md:justify-center max-md:border-0 max-md:bg-transparent"
            >
              <Search aria-hidden />
              {/* The button's name is its own words (WCAG 2.5.3), kept for screen readers on a phone. */}
              <span className="flex-1 text-left max-md:sr-only">{t('search')}</span>
              {/* aria-keyshortcuts names the shortcut, so the key itself is left out of the name. */}
              <kbd
                aria-hidden
                className="border-border bg-surface-2 text-text-muted rounded-sm border px-1.5 font-sans text-xs max-md:hidden"
              >
                {isMac ? t('shortcutMac') : t('shortcutOther')}
              </kbd>
            </Button>
          </div>

          {/* HP1: the help of this screen, its feedback form and the role's guide. */}
          <HelpButton />
          <PartBoundary
            name="notices"
            inPlace={bellBox}
            retry={() =>
              loadBell().then((loaded) => {
                setBell(() => loaded);
              })
            }
          >
            <Bell initial={noticeCount} pushKey={pushKey} />
          </PartBoundary>
          {inboxCount === undefined ? null : <InboxLink count={inboxCount} />}
          <DeferredProfileMenu name={user.name} role={user.role} theme={theme} />
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 px-4 py-6 focus:outline-none md:px-6"
        >
          {children}
        </main>
      </div>

      {paletteWanted ? (
        <ShellPart
          name="search"
          load={loadPalette}
          props={{
            open: paletteOpen,
            onOpenChange: setPaletteOpen,
            nav,
            iconSprite,
            actionIds,
            reach,
          }}
        />
      ) : null}
      {/* The screen-pop of a person who places calls (T4), loaded once the page has come to life. */}
      {screenPop === undefined ? null : (
        <DeferredScreenPop settings={screenPop} companies={companies} />
      )}
      <Toaster
        label={t('notifications')}
        theme={resolvedTheme === 'dark' ? 'dark' : resolvedTheme === 'light' ? 'light' : 'system'}
      />
    </div>
  );
}
