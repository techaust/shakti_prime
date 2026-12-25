import {
  STAFF_ROLE_KEYS,
  type PermissionGrant,
  type Principal,
  type RecordSearchDto,
  type StaffRoleKey,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { searchRecords } from '@shakti/domain';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createTranslator } from 'next-intl';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import { NAV_ITEMS } from './nav';
import { FOUND, id } from './screens/found-records.fixture';
import { staffMenu, staffSettings, visibleActions, visibleNav } from './screens/menu-access';
import { foundEntries, OWN_SCREENS } from './screens/palette';
import { askedRecord, opensRecord, RECORD_PAGES, recordAddress } from './shell/record-place';

// Every door the shell shows a role opens for that role (W51 of docs/runs/phase7/joined-walk.md): the
// lines of the menu, the settings, the screens and the actions the search offers, and each kind of
// record it can find. The pages themselves are asked, each run as the role with every read failing,
// so what is left of them is what they ask of the person. A page that says "not found" is a closed
// door: `nav.ts` and the search ask for less than the page behind them.

const caller = vi.hoisted((): { session?: { principal: Principal; access: object } } => ({}));
class Closed extends Error {}
class Leads extends Error {
  constructor(readonly to: string) {
    super(`leads to ${to}`);
  }
}

vi.mock('./auth/current-principal', async (original) => ({
  ...(await original()),
  currentSession: () => Promise.resolve(caller.session),
  currentPrincipal: () => Promise.resolve(caller.session?.principal),
  currentPrincipalQuietly: () => Promise.resolve(caller.session?.principal),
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
  getTranslations: (namespace?: 'nav') =>
    Promise.resolve(
      createTranslator({
        locale: 'en',
        messages: en,
        ...(namespace === undefined ? {} : { namespace }),
      }),
    ),
  getMessages: () => Promise.resolve(en),
  getLocale: () => Promise.resolve('en'),
}));

interface PageModule {
  default: (props: { params: Promise<object>; searchParams: Promise<object> }) => unknown;
}
const BOS = join(import.meta.dirname, 'app', '(bos)');
const PAGES = readdirSync(BOS, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('/page.tsx'));

/** The page an address opens, with the values its folders take; a named folder before one that takes any. */
function pageOf(pathname: string) {
  const parts = pathname.split('/').slice(1);
  const matches = PAGES.flatMap((file) => {
    const folders = file.split('/').slice(0, -1);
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
  const { default: page } = (await import(join(BOS, file))) as PageModule;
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

function signIn(
  roleKey: StaffRoleKey,
  entityIds: readonly number[],
  permissions: readonly PermissionGrant[] = grantsForRole(roleKey),
): Principal {
  const principal = {
    id: '01990000-0000-7000-8000-00000000d001',
    kind: 'user',
    entityIds,
    roleKey,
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
  return [
    ...new Set<string>([
      ...entries.flatMap((entry) => [entry.href, ...entry.screens.map((s) => s.href)]),
      ...staffSettings(grants).flatMap((group) =>
        group.lines.flatMap((line) => [line.href, ...line.screens.map((s) => s.href)]),
      ),
      ...visibleNav(grants).map((item) => item.href),
      ...visibleActions(grants).map((a) => a.href),
      ...OWN_SCREENS.flatMap((screen) => screen.href ?? []),
    ]),
  ];
}

/** The page of a record of each kind, in the first company, as the way back to it has it. */
const RECORDS = RECORD_PAGES.map(({ path, field }) => {
  const place = path.replace(':company', '1');
  return field === undefined
    ? recordAddress(`${place}/${id(1)}`, '', 1)
    : recordAddress(place, `${field}=${id(1)}`, 1);
});

/** The kinds of record the search reads for the person, by the statement it makes. */
async function kindsFound(principal: Principal) {
  const statements: string[] = [];
  // A read built step by step, such as the team members': its last step answers.
  const built: object = new Proxy(
    {},
    { get: (_, step) => (step === 'limit' ? () => FOUND.people : () => built) },
  );
  const tx = {
    execute: (query: SQL) => {
      statements.push(new PgDialect().sqlToQuery(query).sql);
      return Promise.resolve([]);
    },
    select: () => built,
  };
  const answer = await searchRecords(
    { tx, principal, entityIds: principal.entityIds } as unknown as Parameters<
      typeof searchRecords
    >[0],
    { q: 'zz9' },
  );
  const text = statements.join();
  const read = Object.entries(FOUND)
    .filter(
      ([kind]) => text.includes(` as "${kind}"`) || answer[kind as keyof typeof FOUND].length > 0,
    )
    // Each of the person's own company, as every answer is.
    .map(([kind, hits]) => [
      kind,
      hits.map((hit) => ('entityId' in hit ? { ...hit, entityId: principal.entityIds[0] } : hit)),
    ]);
  return { ...answer, ...Object.fromEntries(read) } as RecordSearchDto;
}

describe.each([
  ['in one company', [1]],
  ['in two companies at once', [1, 2]],
])('every door of the shell opens, %s', (_, companies) => {
  it.each(STAFF_ROLE_KEYS)('%s: the menu, the settings and the search of pages', async (role) => {
    signIn(role, companies);
    const addresses = doors(role);
    expect(addresses.length).toBeGreaterThan(4);
    const answers = [];
    for (const address of addresses) answers.push(await knock(address));
    expect(answers.filter((answer) => answer !== 'open')).toEqual([]);
  });

  it.each(STAFF_ROLE_KEYS)('%s: each record the search finds', async (role) => {
    const found = await kindsFound(signIn(role, companies));
    const answers = [];
    for (const entry of foundEntries('zz9', found)) answers.push(await knock(entry.href));
    expect(answers.filter((answer) => answer !== 'open')).toEqual([]);
  });
});

describe('every record page a role is led back to opens', () => {
  it.each(STAFF_ROLE_KEYS)('%s: in the company that holds the record', async (role) => {
    const { permissions } = signIn(role, [1, 2]);
    const theirs = RECORDS.filter((address) => {
      const { pathname, search } = new URL(address, 'http://localhost');
      const asked = askedRecord(pathname, search);
      if (asked === undefined) throw new Error(`no record at ${address}`);
      return opensRecord(permissions, asked);
    });
    expect(theirs.length).toBeGreaterThan(1);
    const answers = [];
    for (const address of theirs) answers.push(await knock(address));
    expect(answers.filter((answer) => answer !== 'open')).toEqual([]);
  });
});

describe('the test itself', () => {
  it('meets a closed door: somebody with no grant opens no screen that asks for one', async () => {
    signIn('executive', [1], []);
    const open = [];
    for (const { href, requires } of NAV_ITEMS) {
      if (requires.length > 0 && (await knock(href)) === 'open') open.push(href);
    }
    expect(open).toEqual([]);
  });

  it('knows what a role finds: an engineer vendors and no purchase order', async () => {
    const kinds = async (role: StaffRoleKey) =>
      Object.entries(await kindsFound(signIn(role, [1])))
        .filter(([, hits]) => hits.length > 0)
        .map(([kind]) => kind);
    expect(await kinds('field_engineer')).toEqual(['customers', 'orders', 'projects', 'vendors']);
    expect(await kinds('executive')).toEqual(Object.keys(FOUND));
  });
});
