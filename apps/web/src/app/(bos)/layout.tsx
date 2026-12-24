import { hasGrant, ThemeSchema } from '@shakti/contracts';
import { earlyPressScript } from '@shakti/ui/early-press';
import { getTranslations } from 'next-intl/server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { inboxCount } from '../../actions/agents';
import { noticeCount } from '../../actions/notifications';
import { vapidConfig } from '../../notifications/push';
import { currentSession } from '../../auth/current-principal';
import { screenPopSettings } from '../../calls/settings';
import { AppShell } from '../../components/shell/app-shell';
import { menuIconsHref } from '../../components/shell/menu-icons';
import { shellNav } from '../../components/shell/nav-entries';
import { isSidebarCollapsed, SIDEBAR_COOKIE } from '../../components/shell/sidebar-state';
import type { ShellSettings } from '../../components/shell/staff-menu';
import { ContrastSync, ThemeSync } from '../../components/theme-sync';
import { ClientMessages } from '../../i18n/client-messages';
import type { RoleNameKey } from '../../i18n/types';
import { requestNonce } from '../../nonce';
import {
  menuWords,
  searchReach,
  staffMenu,
  staffSettings,
  visibleActions,
} from '../../screens/menu-access';
import { expiredSignInPath } from '../../session-gate';
import { CONTRAST_COOKIE, isHighContrast } from '../../theme';

/**
 * The BOS route group: nobody reaches a screen without a usable session. The proxy has already
 * sent a request without a session cookie to sign-in; this is the full check. Pages check again,
 * because a layout does not re-run on every client navigation. The shell shows only the screens
 * the principal's own grants open.
 */
export default async function BosLayout({ children }: { children: ReactNode }) {
  const session = await currentSession();
  // A cookie that names no live session (it expired or was ended): sign in, and back here (WEB-7).
  if (!session) redirect(expiredSignInPath(await headers()));
  if (session.blocked !== undefined) redirect('/sign-in?reason=no_access');
  if (!session.principal) redirect('/two-factor');
  const principal = session.principal;
  const roles = await getTranslations('roles');
  const theme = ThemeSchema.catch('system').parse(session.access.theme);
  const jar = await cookies();
  const collapsed = isSidebarCollapsed(jar.get(SIDEBAR_COOKIE)?.value);
  // The profile's contrast, and whether this device's first-paint cookie still says otherwise.
  const high = session.access.contrast === 'high';
  const contrastStale = isHighContrast(jar.get(CONTRAST_COOKIE)?.value) !== high;
  const menu = staffMenu(principal.permissions, principal.roleKey);
  const nav = shellNav(principal.permissions);
  const names = await getTranslations('settingsList');
  const settings: ShellSettings = staffSettings(principal.permissions).map(({ key, lines }) => ({
    key,
    name: names(`groups.${key}`),
    lines: lines.map((line) => ({ ...line, name: names(`lines.${line.key}.name`) })),
  }));
  // The Agent Inbox's count in the top bar, for whoever acts on an inbox; read again whenever the
  // page is refreshed, as the inbox does after each decision. A failed read shows no count.
  // The bell's unread count, for everyone signed in; a failed read shows no count.
  const [inbox, notices] = await Promise.all([
    hasGrant(principal.permissions, 'agents.inbox.act', 'own') ? inboxCount() : undefined,
    noticeCount(),
  ]);
  const early = await getTranslations('earlyPress');
  const words = {
    waits: early('waits'),
    escape: early('escape'),
    stop: early('doNotSend'),
    stopped: early('stopped'),
    changed: early('changed'),
    freed: early('freed'),
  };
  return (
    // The shell's words; each screen adds its own in its folder's layout (WEB-1).
    <ClientMessages scope="bos" keep={menuWords(principal.permissions, menu)}>
      {/* Before any form, so that none ever sends itself. The browser hides the nonce it was given. */}
      <script
        nonce={await requestNonce()}
        dangerouslySetInnerHTML={{ __html: earlyPressScript(words) }}
        suppressHydrationWarning
      />
      <ThemeSync saved={theme} />
      {contrastStale ? <ContrastSync saved={high} /> : null}
      <AppShell
        person={{
          name: session.access.name,
          // A signed-in person always holds a staff role; agents never sign in here.
          role: roles(principal.roleKey as RoleNameKey),
          takesLeads: hasGrant(principal.permissions, 'crm.lead.write', 'own'),
          myWork: menu.myWork?.href,
          theme,
        }}
        companies={session.access.entities.map((e) => ({
          entityId: e.entityId,
          label: e.entityName,
        }))}
        activeCompany={principal.entityIds.length === 1 ? principal.entityIds[0] : undefined}
        // The menu is built here, so its tables stay out of the browser's JavaScript; the shell
        // draws its icons from one sprite the browser keeps, so their drawings stay out of the HTML.
        menu={menu}
        settings={settings}
        talk={nav.find((screen) => screen.id === 'voice')?.href}
        nav={nav}
        iconSprite={menuIconsHref()}
        actionIds={visibleActions(principal.permissions).map((action) => action.id)}
        reach={searchReach(principal.permissions)}
        sidebarCollapsed={collapsed}
        inboxCount={inbox === undefined ? undefined : inbox.ok ? inbox.data.open : null}
        noticeCount={notices.ok ? notices.data.unread : null}
        pushKey={vapidConfig()?.publicKey ?? null}
        // The screen-pop of a person who places calls (T4), with its ticket for the ringing route.
        screenPop={screenPopSettings(principal)}
      >
        {children}
      </AppShell>
    </ClientMessages>
  );
}
