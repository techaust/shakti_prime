import { type Principal } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import {
  asMigrator,
  closeDb,
  createTestUser,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import {
  executeCommand,
  executeQuery,
  getItem,
  inviteUser,
  listCustomers,
  listEmployees,
  listHubs,
  listItems,
  listKitPrices,
  listKits,
  listLeaveTypes,
  listPriceLists,
  listPrices,
  listShifts,
  listStockBalances,
  listTeamOptions,
  listUsers,
  listVendors,
  loadAccount360,
  memoryKeyValue,
  memoryMailer,
  readTaxSettings,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { firstExecutive } from '../src/auth/operator-principal';
import {
  DEMO_CLIENT,
  DemoAlreadyRemoved,
  demoEmail,
  demoSet,
  loadDemoData,
  removeDemoData,
  setPasswordLinks,
  type DemoDeps,
} from '../scripts/demo-data-loader';

// The demo data loader of the screen review (scripts/demo-data.ts) on real Postgres: `load` twice
// writes the set once, `remove` takes it off through the commands, and every list a reviewer
// opens then shows none of its items, kits, prices, open leads or live accounts. The database is
// shared with the other suites and never cleaned, so the run's tag keeps its codes, names, phones
// and addresses its own.
vi.setConfig({ testTimeout: 120_000 });

// Long enough to satisfy Better Auth, low-entropy so the secret scan does not mistake it for a key.
const TEST_AUTH_SECRET = 'test-only-secret-test-only-secret-test-only-secret';
const RUN = testTag(8).toUpperCase();
const set = demoSet({
  tag: RUN,
  phone: (() => {
    const phones = Array.from({ length: 5 }, () => testPhone());
    return (index: number) => phones[index] ?? '';
  })(),
});
const forgotten: string[] = [];
// The shared price lists the loader makes when none is live; they stay after remove, so the file
// archives them itself and leaves no live list for another file's price lists to overlap.
const madeLists: string[] = [];
let operator: Principal;
let deps: DemoDeps;

afterAll(async () => {
  if (madeLists.length > 0) {
    await asMigrator(
      (m) => m`update price_lists set archived_at = now()
        where id = any(${madeLists}::uuid[]) and archived_at is null`,
    );
  }
  await closeAuthDb();
  await closeDb();
});

beforeAll(async () => {
  const executive = await createTestUser(
    [1, 2, 3, 4].map((entityId) => ({ entityId, roleKey: 'executive' as const })),
    { twoFactorEnabled: true, name: 'Demo loader Executive' },
  );
  operator = principalFor('executive', [1, 2, 3, 4], { id: executive.id });
  deps = {
    operator,
    set,
    emailDomain: `run-${RUN.toLowerCase()}.example.com`,
    issueLink: setPasswordLinks(
      {
        keyValue: memoryKeyValue(),
        mailer: memoryMailer(),
        fetch: () => Promise.reject(new Error('no network in this test')),
        now: () => new Date(),
        turnstileSecretKey: 'secret',
      },
      { baseURL: 'http://localhost:3000', secret: TEST_AUTH_SECRET },
    ),
    forget: (userId) => {
      forgotten.push(userId);
      return Promise.resolve();
    },
    log: (line) => {
      const made = /made the shared \w+ price list ([0-9a-f-]{36})/.exec(line);
      if (made?.[1] !== undefined) madeLists.push(made[1]);
    },
  };
});

const read = <T>(fn: Parameters<typeof executeQuery<T>>[2], entityIds?: number[]) =>
  executeQuery(operator, entityIds === undefined ? {} : { entityIds }, fn, { name: 'demoTest' });

async function demoUsers() {
  const found = [];
  let cursor: string | undefined;
  do {
    const page = await read((ctx) =>
      listUsers(ctx, cursor === undefined ? { limit: 100 } : { limit: 100, cursor }),
    );
    found.push(...page.items.filter((u) => u.email.endsWith(`@${deps.emailDomain}`)));
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return found;
}

async function customer(name: string) {
  const page = await read((ctx) => listCustomers(ctx, { q: name, limit: 200 }));
  return page.items.filter((row) => row.name === name);
}

async function retailList(): Promise<string> {
  const lists = await read((ctx) => listPriceLists(ctx));
  const live = lists.find(
    (l) => l.tierCode === 'retail' && l.entityId === null && l.state === 'live',
  );
  if (!live) throw new Error('no live retail list');
  return live.id;
}

// Every page of the list, as the loader reads it: the database is never cleaned, so each suite run
// leaves more active items, and by name the demo pump falls past the first page after a few runs.
async function pricedOn(priceListId: string) {
  const rows: { sku: string; price: string | null }[] = [];
  let cursor: string | undefined;
  do {
    const page = await read((ctx) => listPrices(ctx, { priceListId, limit: 200, cursor }));
    rows.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  do {
    const page = await read((ctx) => listKitPrices(ctx, { priceListId, limit: 200, cursor }));
    rows.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return rows.filter((r) => r.sku.startsWith(set.codePrefix)).map((r) => [r.sku, r.price]);
}

describe('the demo data loader', () => {
  it('finds the first Executive who can act, as their sign-in would resolve them', async () => {
    const found = await firstExecutive();
    expect(found.kind).toBe('ready');
    if (found.kind !== 'ready') return;
    expect(found.principal.roleKey).toBe('executive');
    expect(found.principal.permissions).toContainEqual({ key: 'admin.users.write', scope: 'all' });
  });

  it('loads the set once: a second load changes nothing', async () => {
    const first = await loadDemoData(deps);
    expect(first.writes).toBeGreaterThan(0);
    expect(first.accounts).toHaveLength(11);
    for (const account of first.accounts) {
      expect(account.link).toMatch(/^http:\/\/localhost:3000\/.+/);
    }

    const second = await loadDemoData(deps);
    expect(second.writes).toBe(0);
    expect(second.accounts.map((a) => a.link)).toEqual(Array.from({ length: 11 }, () => undefined));

    // Links lost before the session: a fresh one each, and still nothing written by a command.
    const fresh = await loadDemoData({ ...deps, newLinks: true });
    expect(fresh.writes).toBe(0);
    for (const account of fresh.accounts) {
      expect(account.link).toMatch(/^http:\/\/localhost:3000\/.+/);
    }
  });

  it('puts the items, kits and prices, the customers and one account per role in place', async () => {
    const items = await read((ctx) => listItems(ctx, { q: set.codePrefix, limit: 200 }));
    expect(items.items.filter((i) => i.sku.startsWith(set.codePrefix))).toHaveLength(9);
    const kits = await read((ctx) => listKits(ctx, { q: set.codePrefix, limit: 200 }));
    expect(kits.items.filter((k) => k.sku.startsWith(set.codePrefix))).toHaveLength(3);
    for (const thing of [...items.items, ...kits.items]) expect(thing.name).toMatch(/\(demo\)$/);

    const prices = new Map((await pricedOn(await retailList())) as [string, string | null][]);
    expect(prices.get(`${set.codePrefix}KIT-5HP`)).toBe('285000.00');
    expect(prices.get(`${set.codePrefix}PUMP-3HP`)).toBe('31000.00');
    expect(prices.size).toBe(12);

    const bhanwar = set.customers[0];
    if (!bhanwar) throw new Error('the set has no customers');
    const rows = await customer(bhanwar.name);
    expect(rows.map((r) => r.entityId).sort()).toEqual([1, 3]);
    const view = await read(
      (ctx) => loadAccount360(ctx, { accountId: rows[0]?.accountId ?? '', entityId: 1 }),
      [1],
    );
    expect(view.leads).toHaveLength(1);
    expect(view.leads[0]?.stageName).toBe('Qualified');
    expect(view.sites[0]?.tehsil).toBe('Chomu');
    expect(view.timeline.items.some((a) => a.body === bhanwar.note)).toBe(true);
    expect(view.consents).toHaveLength(1);
    expect(view.account.tierName).toBeTruthy();

    const users = await demoUsers();
    expect(users).toHaveLength(11);
    expect(new Set(users.map((u) => u.entityRoles[0]?.roleKey)).size).toBe(11);
    for (const user of users) {
      expect(user.status).toBe('invited');
      expect(user.displayName).toMatch(/\(demo\)$/);
    }
  });

  it('brings what the first quote, purchase and day at work need, on its own records alone', async () => {
    const { setup } = set;
    const { items } = await read((ctx) => listItems(ctx, { q: set.codePrefix, limit: 200 }));
    const own = new Map(
      items.filter((i) => i.sku.startsWith(set.codePrefix)).map((i) => [i.sku, i] as const),
    );
    const id = (code: string) => own.get(`${set.codePrefix}${code}`)?.id ?? '';

    // A made-up rate stands on each demo item and on no HSN code, which real items share.
    const { rates } = await read((ctx) => readTaxSettings(ctx));
    const made = rates.filter((rate) => rate.sourceRef === setup.taxSource);
    expect(made.every((rate) => rate.hsn === null && rate.itemId !== null)).toBe(true);
    const mine = made.filter((rate) => [...own.values()].some((i) => i.id === rate.itemId));
    expect(mine.map((rate) => rate.ratePct)).toEqual(Array.from({ length: 9 }, () => '10.00'));

    for (const pump of ['PUMP-3HP', 'PUMP-5HP', 'PUMP-7.5HP']) {
      const { curve } = await read((ctx) => getItem(ctx, { itemId: id(pump) }));
      expect(curve).toHaveLength(4);
    }

    const { hubs } = await read((ctx) => listHubs(ctx, {}));
    const hub = hubs.find((h) => h.code === setup.hub.code);
    expect(hub?.name).toMatch(/\(demo\)$/);
    expect(hub?.bins.map((b) => b.kind).sort()).toEqual(['dispatch', 'receiving', 'storage']);
    const stock = await read(
      (ctx) => listStockBalances(ctx, { entityId: 1, hubId: hub?.id ?? '', limit: 100 }),
      [1],
    );
    expect(
      stock.items.map((b) => [b.sku.replace(set.codePrefix, ''), b.free, b.isSerialTracked]),
    ).toEqual(
      expect.arrayContaining([
        ['PUMP-3HP', '3.000', false],
        ['MOD-540', '24.000', false],
        ['PUMP-5HP', '2.000', true],
      ]),
    );

    for (const vendor of setup.vendors) {
      const page = await read((ctx) => listVendors(ctx, { q: vendor.name }));
      expect(page.items).toMatchObject([{ name: vendor.name, itemCount: vendor.items.length }]);
    }

    // Everybody of the company but the Executive, with a shift and their days.
    const staff = await read((ctx) => listEmployees(ctx, { q: RUN, limit: 200 }), [1]);
    expect(staff.items).toHaveLength(10);
    expect(staff.items.every((e) => e.signsIn && e.shiftName === setup.shift)).toBe(true);
  });

  it('puts the team lead and the callers in one team, and nobody else, also when loaded before', async () => {
    const team = async () => {
      const options = await read((ctx) => listTeamOptions(ctx));
      return options.teams.filter((t) => t.name === set.team.name);
    };
    const teams = await team();
    expect(teams).toHaveLength(1);
    const inIt = async () =>
      (await demoUsers())
        .filter((u) => u.entityRoles.some((r) => r.teamId === teams[0]?.id))
        .map((u) => u.entityRoles[0]?.roleKey)
        .sort();
    const sales = ['sales_team_lead', 'tele_caller_cc', 'tele_caller_lc'];
    expect(await inIt()).toEqual(sales);

    // As a set loaded before there was a team left them.
    const lead = demoEmail('sales_team_lead', deps.emailDomain);
    await asMigrator(
      (m) => m`update user_entity_roles set team_id = null
                where user_id = (select id from users where email = ${lead})`,
    );
    expect((await loadDemoData(deps)).writes).toBe(1);
    expect(await inIt()).toEqual(sales);
    expect(await team()).toHaveLength(1);
  });

  it('marks every change it made as the script', async () => {
    const devices = await asMigrator(
      (m) => m<{ device: string | null }[]>`
        select distinct device from audit_logs where actor_principal_id = ${operator.id}
          and outcome = 'ok'`,
    );
    expect(devices).toEqual([{ device: DEMO_CLIENT.device }]);
  });

  it('gives the demo leads to the callers once they have set their passwords', async () => {
    const callers = (['tele_caller_cc', 'tele_caller_lc'] as const).map((role) =>
      demoEmail(role, deps.emailDomain),
    );
    const early = await loadDemoData({ ...deps, assign: true });
    expect(early.writes).toBe(0);
    expect(new Set(early.waiting)).toEqual(new Set(callers));

    // Their first password makes them active, as the set-password page does.
    await asMigrator(
      (m) => m`update users set status = 'active' where email = any(${callers}::text[])`,
    );
    const given = await loadDemoData({ ...deps, assign: true });
    expect(given.waiting).toEqual([]);
    // The three leads, and the Lead Converter who then takes qualified ones.
    expect(given.writes).toBe(4);
    const users = await demoUsers();
    const ownerOf = (role: string) => users.find((u) => u.entityRoles[0]?.roleKey === role)?.id;
    for (const [index, role] of [
      [0, 'tele_caller_lc'],
      [1, 'tele_caller_cc'],
      [3, 'tele_caller_cc'],
    ] as const) {
      const name = set.customers[index]?.name ?? '';
      const row = (await customer(name)).find((r) => r.entityId === 1);
      const view = await read(
        (ctx) => loadAccount360(ctx, { accountId: row?.accountId ?? '', entityId: 1 }),
        [1],
      );
      expect(view.leads[0]?.ownerId).toBe(ownerOf(role));
    }
    expect((await loadDemoData({ ...deps, assign: true })).writes).toBe(0);
  });

  it('never takes someone who is not a demo account for one, and names demo accounts elsewhere', async () => {
    const otherDomain = `other-${RUN.toLowerCase()}.example.com`;
    const address = demoEmail('hr_admin', otherDomain);
    await executeCommand(operator, {}, inviteUser, {
      email: address,
      displayName: 'Someone real',
      entityRoles: [{ entityId: 1, roleKey: 'hr_admin' }],
    });
    const result = await removeDemoData({ ...deps, emailDomain: otherDomain });
    expect(result.notDemo).toEqual([address]);
    expect(result.accounts).toEqual([]);
    expect(result.elsewhere).toHaveLength(11);
    const [someone] = await asMigrator(
      (m) => m<{ status: string }[]>`select status from users where email = ${address}`,
    );
    expect(someone?.status).toBe('invited');
  });

  it('removes the set through the commands, and every list then shows none of it', async () => {
    const removed = await removeDemoData(deps);
    expect(removed.writes).toBeGreaterThan(0);

    // Catalogue and Price lists: no demo item, kit or price.
    const items = await read((ctx) => listItems(ctx, { q: set.codePrefix, limit: 200 }));
    expect(items.items.filter((i) => i.sku.startsWith(set.codePrefix))).toEqual([]);
    const kits = await read((ctx) => listKits(ctx, { q: set.codePrefix, limit: 200 }));
    expect(kits.items.filter((k) => k.sku.startsWith(set.codePrefix))).toEqual([]);
    expect(await pricedOn(await retailList())).toEqual([]);

    // Leads: every demo lead is closed, its tasks cancelled, the consent withdrawn.
    for (const c of set.customers) {
      for (const row of await customer(c.name)) {
        const view = await read(
          (ctx) => loadAccount360(ctx, { accountId: row.accountId, entityId: row.entityId }),
          [row.entityId],
        );
        expect(view.leads.map((l) => l.state)).toEqual(view.leads.map(() => 'lost'));
        expect(view.tasks.filter((t) => t.state === 'open')).toEqual([]);
        expect(view.consents.filter((k) => k.withdrawnAt === null)).toEqual([]);
      }
    }

    // People: every demo account is switched off and its cached access dropped.
    const users = await demoUsers();
    // Whoever was on the staff list has left; the Executive reviewer never was on it.
    expect(users.map((u) => u.status)).toEqual(
      users.map((u) => (u.entityRoles[0]?.roleKey === 'executive' ? 'suspended' : 'offboarded')),
    );
    expect(new Set(forgotten)).toEqual(new Set(users.map((u) => u.id)));
  });

  it('takes the hub, the vendors and the staff off with the rest', async () => {
    const { setup } = set;
    const { hubs } = await read((ctx) => listHubs(ctx, {}));
    expect(hubs.filter((h) => h.code === setup.hub.code)).toEqual([]);
    for (const { name } of setup.vendors) {
      expect((await read((ctx) => listVendors(ctx, { q: name }))).items).toEqual([]);
    }
    const staff = await read((ctx) => listEmployees(ctx, { q: RUN, limit: 200 }), [1]);
    // Today is their last day, so they stand on the list until it is over.
    expect(staff.items.every((e) => e.leftOn !== null)).toBe(true);
    const { shifts } = await read((ctx) => listShifts(ctx, {}));
    expect(shifts.filter((x) => x.name === setup.shift)).toEqual([]);
    const { leaveTypes } = await read((ctx) => listLeaveTypes(ctx, {}));
    expect(leaveTypes.filter((x) => x.name === setup.leave.name)).toEqual([]);
  });

  it('keeps the customers, marked as demo data: no command archives a customer', async () => {
    for (const c of set.customers) {
      const rows = await customer(c.name);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.name).toMatch(/\(demo\)$/);
    }
  });

  it('removes nothing more a second time, and refuses to load a removed set again', async () => {
    expect((await removeDemoData(deps)).writes).toBe(0);
    await expect(loadDemoData(deps)).rejects.toBeInstanceOf(DemoAlreadyRemoved);
  });
});
