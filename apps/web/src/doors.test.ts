import { STAFF_ROLE_KEYS, type Principal, type StaffRoleKey } from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createTranslator } from 'next-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import { OWN_SCREENS, PALETTE_ACTIONS } from './screens/palette';
import { staffMenu, staffSettings, visibleNav } from './screens/menu-access';

// Every door the shell shows a role opens for that role (W51 of docs/runs/phase7/joined-walk.md): the
// lines of the menu, the settings, the screens and the actions the search offers, and each kind of
// record it can find. The pages themselves are asked, each run as the role with every read failing,
// so what is left of them is what they ask of the person. A page that says "not found" is a closed
// door: `nav.ts` and the search ask for less than the page behind them.

const caller = vi.hoisted(() => ({ session: undefined as unknown }));
class Closed extends Error {}
class Leads extends Error {
  constructor(readonly to: string) {
    super(`leads to ${to}`);
  }
}

vi.mock('./auth/current-principal', async (original) => ({
  ...(await original()),
  currentSession: () => Promise.resolve(caller.session),
  currentPrincipal: () => Promise.resolve((caller.session as { principal: Principal }).principal),
  currentPrincipalQuietly: () =>
    Promise.resolve((caller.session as { principal: Principal }).principal),
}));
vi.mock('@shakti/domain', async (original) => ({
  ...(await original<object>()),
  executeQuery: () => Promise.reject(new Error('no read here')),
}));
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, has: () => false, getAll: () => [] }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  notFound: () => {
    throw new Closed('not found');
  },
  redirect: (to: string) => {
    throw new Leads(to);
  },
}));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace?: never) =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
  getMessages: () => Promise.resolve(en),
  getLocale: () => Promise.resolve('en'),
}));

type PageModule = {
  default: (props: { params: Promise<object>; searchParams: Promise<object> }) => unknown;
};
const PAGES = import.meta.glob<PageModule>('./app/(bos)/**/page.tsx');

/** The page an address opens, with the values its folders take; a named folder before one that takes any. */
function pageOf(pathname: string) {
  const parts = pathname.split('/').slice(1);
  const matches = Object.keys(PAGES).flatMap((file) => {
    const folders = file.split('/').slice(3, -1);
    const params: Record<string, string> = {};
    const fits =
      folders.length === parts.length &&
      folders.every((folder, i) => {
        const value = parts[i] ?? '';
        const name = /^\[(\w+)\]$/.exec(folder)?.[1];
        if (name !== undefined) params[name] = value;
        return name !== undefined || folder === value;
      });
    return fits ? [{ file, params }] : [];
  });
  const [page] = matches.sort(
    (a, b) => Object.keys(a.params).length - Object.keys(b.params).length,
  );
  if (page === undefined) throw new Error(`no page at ${pathname}`);
  return page;
}

/** What the address does for the person signed in: 'open', or why it is closed to them. */
async function knock(address: string, from: readonly string[] = []): Promise<string> {
  const { pathname, searchParams } = new URL(address, 'http://localhost');
  const { file, params } = pageOf(pathname);
  const { default: page } = (await PAGES[file]?.()) ?? {};
  if (page === undefined) throw new Error(`no page in ${file}`);
  try {
    await page({
      params: Promise.resolve(params),
      searchParams: Promise.resolve(Object.fromEntries(searchParams)),
    });
  } catch (error) {
    if (error instanceof Closed) return `${[...from, address].join(' to ')} says it is not there`;
    // An old address, or one that only leads on: the page it leads to is the door.
    if (error instanceof Leads && !from.includes(error.to)) {
      return knock(error.to, [...from, address]);
    }
    // Any other fault is of the read that failed, which came after what the page asks.
  }
  return 'open';
}

function signIn(roleKey: StaffRoleKey, entityIds: readonly number[]) {
  const permissions = grantsForRole(roleKey);
  const principal = {
    id: '01990000-0000-7000-8000-00000000d001',
    kind: 'user',
    entityIds,
    roleKeys: [roleKey],
    permissions,
  } as unknown as Principal;
  caller.session = {
    principal,
    access: {
      name: 'Somebody',
      theme: 'system',
      contrast: 'normal',
      entities: entityIds.map((entityId) => ({
        entityId,
        entityName: `Company ${String(entityId)}`,
        roleKey,
        grants: permissions,
        teamId: null,
      })),
    },
  };
  return principal;
}

/** Every address the shell offers the role, by the name it goes by there. */
function doors(role: StaffRoleKey): string[] {
  const grants = grantsForRole(role);
  const menu = staffMenu(grants, role);
  const entries = [
    menu.home,
    ...menu.lines,
    ...menu.areas.flatMap((area) => area.entries),
    ...menu.bar,
    ...(menu.reports === undefined ? [] : [menu.reports]),
    ...(menu.settings === undefined ? [] : [menu.settings]),
    ...(menu.myWork === undefined ? [] : [menu.myWork]),
  ];
  const held = new Set(grants.map((g) => g.key));
  return [
    ...new Set<string>([
      ...entries.flatMap((entry) => [entry.href, ...entry.screens.map((s) => s.href)]),
      ...staffSettings(grants).flatMap((group) =>
        group.lines.flatMap((line) => [line.href, ...line.screens.map((s) => s.href)]),
      ),
      ...visibleNav(grants).map((item) => item.href),
      ...PALETTE_ACTIONS.filter((a) => a.requires.every((g) => held.has(g.key))).map((a) => a.href),
      ...OWN_SCREENS.flatMap((screen) => screen.href ?? []),
    ]),
  ];
}
