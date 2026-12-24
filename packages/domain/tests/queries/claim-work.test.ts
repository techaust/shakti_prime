import {
  AGENT_PRINCIPAL_IDS,
  CUSTOMER_PRODUCT_LIMIT,
  hasGrant,
  newId,
  type Principal,
  STAFF_ROLE_KEYS,
  TAB_COUNT_LIMIT,
  type WarrantyClaimChangedDto,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cancelStockCount, startStockCount } from '../../src/commands/inventory/counts';
import {
  identifyWarrantySerial,
  raiseWarrantyClaim,
  raiseWarrantyRma,
  rejectWarrantyClaim,
  replaceWarranty,
  settleWarrantyClaim,
} from '../../src/commands/inventory/warranty';
import { istCalendarDate } from '../../src/numbering/financial-year';
import {
  listClaimWork,
  listCustomerProducts,
  readClaimLog,
  readClaimTabs,
} from '../../src/queries/inventory/claim-work';
import { getWarrantyClaim } from '../../src/queries/inventory/warranty';
import { reservationFixture } from '../stock/reservation-fixture';
import {
  deliveredOrder,
  freshItem,
  gain,
  type ReturnsWorld,
  run,
  serialOf,
} from '../stock/returns-fixture';
import { stockFixture } from '../stock/stock-fixture';
import { everyPage } from '../stock/work-fixture';
import { withoutIds } from '../fixtures/without-ids';

// The Warranty claims screens' reads (vs-returns): who has the next move and since when, what a
// claim can be started on, and what is recorded of a claim; for every role, over one company and
// several, with no cost for anyone.

const [ONE, TWO, THREE] = [1, 2, 3];
const DAY = 86_400_000;

let exec: Principal;
let both: Principal;
let pump = '';
const worlds = new Map<number, ReturnsWorld>();
const worldOf = (e: number): ReturnsWorld => {
  const w = worlds.get(e);
  if (w === undefined) throw new Error(`no world in ${String(e)}`);
  return w;
};
const ids: Record<string, string> = {};
const id = (name: string): string => {
  const found = ids[name];
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
};
const mine = (rows: readonly { id: string }[]) =>
  rows.flatMap((r) => Object.keys(ids).filter((name) => ids[name] === r.id));

const list = (who: Principal, input: Record<string, unknown>, now?: Date) =>
  asPrincipal(who, (ctx) => listClaimWork(ctx, { limit: 100, ...input }, now));
/** Every page of them: these companies hold the claims of other suites too. */
const all = async (who: Principal, input: Record<string, unknown>, now?: Date) => ({
  items: await everyPage((cursor) => list(who, { ...input, cursor }, now)),
});
const products = (who: Principal, input: Record<string, unknown>, now?: Date) =>
  asPrincipal(who, (ctx) => listCustomerProducts(ctx, input, now));
const log = (who: Principal, claimId: string, entityId = ONE) =>
  asPrincipal(who, (ctx) => readClaimLog(ctx, { entityId, claimId }));
const noOf = (n: number, e = ONE) => `CW-${worldOf(e).f.tag}-${String(n).padStart(2, '0')}`;

const step = (command: Parameters<typeof run>[1], e: number, claimId: string, part = {}) =>
  run<WarrantyClaimChangedDto>(worldOf(e).manager, command, { entityId: e, claimId, ...part });

async function raised(e: number, fault: string, serialId?: string): Promise<string> {
  const claim = await run<WarrantyClaimChangedDto>(worldOf(e).manager, raiseWarrantyClaim, {
    entityId: e,
    accountId: worldOf(e).f.account,
    siteId: worldOf(e).f.site,
    reportedFault: fault,
    ...(serialId === undefined ? {} : { serialId }),
  });
  return claim.id;
}

/** Puts a claim's times back, as if it had been raised and moved on then. */
const setBack = (claimId: string, raisedDays: number, changedDays: number) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update warranty_claims
                  set created_at = now() - make_interval(days => ${raisedDays}),
                      state_changed_at = now() - make_interval(days => ${changedDays})
                where id = ${claimId}`;
    }),
  );

const serialId = async (n: number) => (await serialOf(pump, noOf(n))).id;

/** A claim taken as far as the vendor. */
async function sentToVendor(n: number, replacement: number): Promise<string> {
  const w = worldOf(ONE);
  const claimId = await raised(ONE, 'Runs and then stops', await serialId(n));
  await step(replaceWarranty, ONE, claimId, {
    fromBinId: w.s.binB,
    replacementSerialNo: noOf(replacement),
    faultyBinId: w.quarantine,
  });
  await step(raiseWarrantyRma, ONE, claimId, { vendorId: w.vendor, supplierRmaRef: 'VE-124' });
  return claimId;
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  both = await createTestPrincipal('inventory_manager', [ONE, TWO]);
  const s = await stockFixture(exec.id);
  const quarantine = newId();
  await asMigrator(
    (m) => m`insert into bins (id, warehouse_id, code, kind, created_by)
      values (${quarantine}, ${s.hub}, 'Q1', 'quarantine', ${exec.id})`,
  );
  for (const e of [ONE, TWO, THREE]) {
    const manager = await createTestPrincipal('inventory_manager', [e]);
    const lc = await createTestPrincipal('tele_caller_lc', [e]);
    const f = await reservationFixture(e, lc.id, `30208${String(e)}`);
    const vendor = newId();
    await asMigrator(async (m) => {
      await m`insert into vendors (id, name, state_code, created_by)
        values (${vendor}, ${`Claim work vendor ${f.tag}`}, '08', ${exec.id})`;
      await m`update customer_sites set village = 'Sarangpura' where id = ${f.site}`;
    });
    worlds.set(e, {
      E: e,
      s,
      f,
      quarantine,
      surplus: '',
      manager,
      lc,
      exec,
      checker: manager,
      vendor,
    });
  }
  const w = worldOf(ONE);
  pump = await freshItem(w, true);
  const { orderId, dispatchId } = await deliveredOrder(w, [
    {
      itemId: pump,
      qty: '8',
      unitCost: '6321.00',
      serialNos: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => noOf(n)),
    },
  ]);
  ids.order = orderId;
  ids.delivery = dispatchId;
  await gain(w, w.s.binB, pump, '3', '6321.00', [noOf(20), noOf(21), noOf(22)]);

  // With us, the oldest first: which product, a replacement to give, the faulty one still here.
  ids.found = await raised(ONE, 'Trips the breaker', await serialId(2));
  ids.unknown = await raised(ONE, 'No water at all');
  ids.replaced = await raised(ONE, 'Hums and gives little water', await serialId(3));
  await step(replaceWarranty, ONE, ids.replaced, {
    fromBinId: w.s.binB,
    replacementSerialNo: noOf(20),
  });
  ids.two = await raised(TWO, 'The panel is broken');
  ids.three = await raised(THREE, 'The cable burns');
  // With the vendor, and ended both ways.
  ids.sent = await sentToVendor(4, 21);
  ids.settled = await sentToVendor(5, 22);
  await step(settleWarrantyClaim, ONE, ids.settled, {
    settlement: 'credit',
    creditAmount: '7654.32',
  });
  ids.turnedDown = await raised(ONE, 'Fell off the cart');
  await step(rejectWarrantyClaim, ONE, ids.turnedDown, { rejectedReason: 'It was dropped' });
  await setBack(ids.unknown, 9, 9);
  await setBack(ids.found, 6, 1);
  await setBack(ids.replaced, 4, 2);
  await setBack(ids.sent, 20, 12);
}, 240_000);

afterAll(async () => {
  await asMigrator((m) => m`update items set archived_at = now() where id = ${pump}`);
  await closeDb();
});

const opens = (who: Principal) => hasGrant(who.permissions, 'inventory.stock.read', 'entity');

describe('With us', () => {
  it('has the claim raised longest ago first, with what it waits for and what is wrong', async () => {
    const { items: rows } = await all(both, { view: 'with_us' });
    expect(mine(rows)).toEqual(['unknown', 'found', 'replaced', 'two']);
    const row = (name: string) => rows.find((r) => r.id === ids[name]);
    const farm = `Reservation farm ${worldOf(ONE).f.tag}`;
    expect(row('unknown')).toMatchObject({
      entityId: ONE,
      state: 'raised',
      waitsFor: 'product',
      customerName: farm,
      village: 'Sarangpura',
      reportedFault: 'No water at all',
      itemName: null,
      serialNo: null,
      days: 9,
    });
    // Counted from when it was raised, however lately it moved on.
    expect(row('found')).toMatchObject({
      waitsFor: 'replacement',
      serialNo: noOf(2),
      days: 6,
    });
    expect(row('replaced')).toMatchObject({ waitsFor: 'send_to_vendor', days: 4 });
    expect(row('two')).toMatchObject({ entityId: TWO, days: 0 });
  });

  it('takes one of its states, as Home opens it, and no other tab’s', async () => {
    const { items: rows } = await all(both, { view: 'with_us', state: 'serial_identified' });
    expect(mine(rows)).toEqual(['found']);
    expect(new Set(rows.map((r) => r.state))).toEqual(new Set(['serial_identified']));
    await expect(list(both, { view: 'with_us', state: 'closed' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });

  it('pages without repeating or losing a claim while one moves on', async () => {
    // One at a time from the first of this suite's claims, wherever other suites' stand.
    const before = (await all(both, { view: 'with_us' })).items.findIndex(
      (r) => r.id === ids.unknown,
    );
    const rows: { id: string }[] = [];
    let cursor =
      before === 0 ? undefined : (await list(both, { view: 'with_us', limit: before })).nextCursor;
    while (cursor !== null && !rows.some((r) => r.id === ids.two)) {
      const page = await list(both, { view: 'with_us', limit: 1, cursor });
      expect(page.items).toHaveLength(1);
      rows.push(...page.items);
      cursor = page.nextCursor;
      if (rows.length === 1) await setBack(id('replaced'), 4, 0);
    }
    expect(mine(rows)).toEqual(['unknown', 'found', 'replaced', 'two']);
  });
});

describe('With the vendor', () => {
  it('counts the days in India since it was sent', async () => {
    const now = new Date();
    const [row] = (await all(both, { view: 'with_vendor' }, now)).items.filter(
      (r) => r.id === ids.sent,
    );
    expect(row).toMatchObject({
      waitsFor: 'vendor_answer',
      vendorName: `Claim work vendor ${worldOf(ONE).f.tag}`,
      supplierRmaRef: 'VE-124',
      days: 12,
    });
    // A new day in India begins at 18:30 of the day before in UTC.
    const sent = new Date(row?.since ?? '');
    const [y, m, d] = istCalendarDate(sent).split('-').map(Number);
    const nextDay = Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) + 1) - 5.5 * 3_600_000;
    const days = async (at: number) =>
      (await all(both, { view: 'with_vendor' }, new Date(at))).items.find((r) => r.id === ids.sent)
        ?.days;
    expect(await days(nextDay - 1000)).toBe(0);
    expect(await days(nextDay)).toBe(1);
    expect(await days(nextDay + 30 * DAY)).toBe(31);
  });

  it('asks for a person on the fifteenth day in India, and not on the fourteenth', async () => {
    const [row] = (await all(both, { view: 'with_vendor' })).items.filter((r) => r.id === ids.sent);
    const sent = istCalendarDate(new Date(row?.since ?? ''));
    // The first moment, in India, of the day this many days after it was sent.
    const dayAfter = (days: number) =>
      new Date(Date.parse(`${sent}T00:00:00+05:30`) + days * DAY).getTime();
    const late = async (at: number) => {
      const now = new Date(at);
      const found = (await all(both, { view: 'with_vendor' }, now)).items.find(
        (r) => r.id === ids.sent,
      );
      const page = await asPrincipal(both, (ctx) =>
        getWarrantyClaim(ctx, { entityId: ONE, claimId: id('sent') }, now),
      );
      // The claim's page says what the list says.
      expect(page.vendorWait).toEqual({ days: found?.days, ask: found?.askVendor });
      const tabs = await asPrincipal(both, (ctx) => readClaimTabs(ctx, { entityId: ONE }, now));
      const rows = (await all(both, { view: 'with_vendor', entityId: ONE }, now)).items;
      expect(tabs.askVendor).toBe(Math.min(rows.filter((r) => r.askVendor).length, 100));
      // Those that ask stand before those that do not.
      const order = rows.map((r) => r.askVendor);
      expect(order).toEqual([...order].sort((a, b) => Number(b) - Number(a)));
      return [found?.days, found?.askVendor];
    };
    expect(await late(dayAfter(14))).toEqual([14, false]);
    expect(await late(dayAfter(15) - 1000)).toEqual([14, false]);
    expect(await late(dayAfter(15))).toEqual([15, true]);
    expect(await late(dayAfter(40))).toEqual([40, true]);
  });

  it('asks after no claim that is with us or finished, however old', async () => {
    const now = new Date(Date.now() + 100 * DAY);
    for (const view of ['with_us', 'finished']) {
      const { items: rows } = await all(both, { view }, now);
      expect(rows.length, view).toBeGreaterThan(0);
      expect(
        rows.some((r) => r.askVendor),
        view,
      ).toBe(false);
    }
    const page = await asPrincipal(both, (ctx) =>
      getWarrantyClaim(ctx, { entityId: ONE, claimId: id('settled') }, now),
    );
    expect(page.vendorWait).toBeNull();
  });
});

describe('Finished', () => {
  it('has the last one to end first, with how it ended', async () => {
    const { items: rows } = await all(both, { view: 'finished' });
    expect(mine(rows)).toEqual(['turnedDown', 'settled']);
    expect(rows.find((r) => r.id === ids.turnedDown)).toMatchObject({
      rejectedReason: 'It was dropped',
      settlement: null,
      waitsFor: null,
      days: null,
    });
    expect(rows.find((r) => r.id === ids.settled)).toMatchObject({
      settlement: 'credit',
      waitsFor: null,
      days: null,
    });
  });
});

describe('the search', () => {
  const find = async (q: string, view = 'with_us', who = both) =>
    mine((await all(who, { view, q })).items);

  it('finds a claim by its customer, by any of its serial numbers and by its number', async () => {
    const tag = worldOf(ONE).f.tag;
    expect(await find(`reservation farm ${tag}`)).toEqual(['unknown', 'found', 'replaced']);
    expect(await find(noOf(2).toLowerCase())).toEqual(['found']);
    // What was given in its place is asked about too.
    expect(await find(noOf(20))).toEqual(['replaced']);
    expect(await find(noOf(21), 'with_vendor')).toEqual(['sent']);
    expect(await find(noOf(5), 'finished')).toEqual(['settled']);
    const claim = await asPrincipal(both, (ctx) =>
      getWarrantyClaim(ctx, { entityId: ONE, claimId: id('replaced') }),
    );
    expect(await find(claim.claimNo.toLowerCase())).toEqual(['replaced']);
    const number = String(Number(/\d+$/.exec(claim.claimNo)?.[0]));
    const byNumber = (await all(both, { view: 'with_us', entityId: ONE, q: number })).items;
    expect(mine(byNumber)).toContain('replaced');
    expect(
      byNumber.every(
        (r) => new RegExp(`\\D0*${number}$`).test(r.claimNo) || r.serialNo?.includes(number),
      ),
    ).toBe(true);
  });

  it('keeps to the tab, its state and the company, and reads no wildcard', async () => {
    const tag = worldOf(ONE).f.tag;
    expect(await find(noOf(2), 'with_vendor')).toEqual([]);
    const { items } = await all(both, { view: 'with_us', state: 'raised', q: `farm ${tag}` });
    expect(mine(items)).toEqual(['unknown']);
    expect((await all(both, { view: 'with_us', entityId: TWO, q: noOf(2) })).items).toEqual([]);
    expect(await find(`farm%${tag}`)).toEqual([]);
    expect(await find('____')).toEqual([]);
    // One letter is in every name: it finds none by it.
    expect((await all(both, { view: 'with_us', q: 'r' })).items).toEqual([]);
    expect(await find('No such customer')).toEqual([]);
  });

  it('pages what it finds, the same on both pools', async () => {
    const q = `farm ${worldOf(ONE).f.tag}`;
    for (const pool of ['app_user', 'app_reader'] as const) {
      const rows = await everyPage((cursor) =>
        asPrincipalOn(both, pool, (ctx) =>
          listClaimWork(ctx, { view: 'with_us', q, limit: 1, cursor }),
        ),
      );
      expect(mine(rows), pool).toEqual(['unknown', 'found', 'replaced']);
    }
  });

  it('confirms no customer to a role whose rows name none', async () => {
    const name = `Reservation farm ${worldOf(ONE).f.tag}`;
    let hidden = 0;
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      if (!opens(who)) continue;
      const named = hasGrant(who.permissions, 'crm.account.read', 'entity');
      hidden += named ? 0 : 1;
      expect(await find(name, 'with_us', who), role).toEqual(
        named ? ['unknown', 'found', 'replaced'] : [],
      );
      expect(await find(noOf(2), 'with_us', who), role).toEqual(['found']);
    }
    expect(hidden).toBeGreaterThan(0);
  });
});

describe('who reads the claims', () => {
  it('every staff role that reads the company’s stock, and none is told a cost', async () => {
    for (const role of STAFF_ROLE_KEYS) {
      const who = principalFor(role, [ONE], { id: exec.id });
      const reads = [
        () => list(who, { view: 'with_us' }),
        () => asPrincipal(who, (ctx) => readClaimTabs(ctx, {})),
        () => log(who, id('settled')),
      ];
      for (const read of reads) {
        if (opens(who)) await expect(read(), role).resolves.toBeDefined();
        else await expect(read(), role).rejects.toMatchObject({ code: 'forbidden' });
      }
      const starts = hasGrant(who.permissions, 'inventory.warranty.write', 'entity');
      const offer = products(who, { accountId: worldOf(ONE).f.account });
      if (starts) await expect(offer, role).resolves.toBeDefined();
      else await expect(offer, role).rejects.toMatchObject({ code: 'forbidden' });
      if (!opens(who)) continue;
      const answers = [
        ...(await Promise.all(
          ['with_us', 'with_vendor', 'finished'].map((view) => all(who, { view })),
        )),
        await log(who, id('settled')),
      ];
      expect(withoutIds(answers), role).not.toMatch(/6321|7654|cost|amount|price|value/i);
      // The customer's name follows who may read the customer.
      const [row] = (answers[0] as Awaited<ReturnType<typeof all>>).items.filter(
        (r) => r.id === ids.unknown,
      );
      expect(row?.customerName !== null, role).toBe(
        hasGrant(who.permissions, 'crm.account.read', 'entity'),
      );
    }
  });

  it('in one company, in all of the request’s, and in none beside', async () => {
    expect(mine((await all(both, { view: 'with_us', entityId: TWO })).items)).toEqual(['two']);
    expect(mine((await all(worldOf(THREE).manager, { view: 'with_us' })).items)).toEqual(['three']);
    for (const read of [
      () => list(both, { view: 'with_us', entityId: THREE }),
      () => asPrincipal(both, (ctx) => readClaimTabs(ctx, { entityId: THREE })),
      () => products(both, { entityId: THREE, accountId: worldOf(THREE).f.account }),
      () => log(both, id('three'), THREE),
    ]) {
      await expect(read()).rejects.toMatchObject({ code: 'forbidden' });
    }
    // Asked for in a company they hold, another's claim or customer is not there.
    await expect(log(both, id('three'))).rejects.toMatchObject({ code: 'not_found' });
    await expect(products(both, { accountId: worldOf(THREE).f.account })).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('no agent and no voice session', async () => {
    const permissions = principalFor('executive', [ONE]).permissions;
    for (const who of [
      {
        ...principalFor('agent:chief', [ONE], { id: AGENT_PRINCIPAL_IDS['agent:chief'] }),
        permissions,
      },
      await createTestVoicePrincipal('executive', [ONE]),
    ]) {
      for (const read of [
        () => list(who, { view: 'with_us' }),
        () => asPrincipal(who, (ctx) => readClaimTabs(ctx, {})),
        () => products(who, { accountId: worldOf(ONE).f.account }),
        () => log(who, id('sent')),
      ]) {
        await expect(read()).rejects.toMatchObject({ code: 'forbidden' });
      }
    }
  });

  it('every claim with the vendor, as the table has them, on both pools', async () => {
    const rows = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from warranty_claims where entity_id = ${ONE} and state = 'rma_raised'`,
    );
    for (const pool of ['app_user', 'app_reader'] as const) {
      const now = await everyPage((cursor) =>
        asPrincipalOn(both, pool, (ctx) =>
          listClaimWork(ctx, { view: 'with_vendor', entityId: ONE, limit: 100, cursor }),
        ),
      );
      expect(now.map((r) => r.id).sort(), pool).toEqual(rows.map((r) => r.id).sort());
    }
  });
});

describe('the tabs', () => {
  it('count the claims of the request’s companies, up to 100', async () => {
    const tabs = await asPrincipal(both, (ctx) => readClaimTabs(ctx, {}));
    const [row] = await asMigrator(
      (m) => m<{ us: number; vendor: number; done: number }[]>`
        select count(*) filter (where state in ('raised', 'serial_identified', 'replacement_issued'))::int as us,
               count(*) filter (where state = 'rma_raised')::int as vendor,
               count(*) filter (where state in ('closed', 'rejected'))::int as done
          from warranty_claims where entity_id in (${ONE}, ${TWO})`,
    );
    const cap = (n = 0) => Math.min(n, TAB_COUNT_LIMIT);
    expect(tabs).toEqual({
      withUs: cap(row?.us),
      withVendor: cap(row?.vendor),
      finished: cap(row?.done),
      askVendor: expect.any(Number) as number,
    });
  });
});

describe('what a claim is started on', () => {
  it('lists the customer’s products with the last day of each warranty and why one cannot be chosen', async () => {
    const today = istCalendarDate(new Date());
    const yesterday = istCalendarDate(new Date(Date.now() - DAY));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update serials set warranty_until = ${today}::date where id = ${await serialId(6)}`;
        await tx`update serials set warranty_until = ${yesterday}::date where id = ${await serialId(7)}`;
        await tx`update serials set warranty_until = null where id = ${await serialId(8)}`;
      }),
    );
    const answer = await products(both, { accountId: worldOf(ONE).f.account });
    expect(answer).toMatchObject({
      accountId: worldOf(ONE).f.account,
      entityIds: [ONE],
      more: false,
    });
    const refusals = Object.fromEntries(answer.products.map((p) => [p.serialNo, p.refusal]));
    expect(refusals).toMatchObject({
      [noOf(1)]: null,
      [noOf(2)]: 'claim_open',
      [noOf(3)]: 'claim_open',
      // The last day of a warranty is a day of it.
      [noOf(6)]: null,
      [noOf(7)]: 'warranty_ended',
      [noOf(8)]: 'no_warranty',
    });
    // Those that went back to the vendor are with the customer no more.
    expect(refusals[noOf(4)]).toBeUndefined();
    // Whatever can be chosen stands before whatever cannot.
    const order = answer.products.map((p) => p.refusal === null);
    expect(order).toEqual([...order].sort((a, b) => Number(b) - Number(a)));
    expect(answer.products.find((p) => p.serialNo === noOf(7))).toMatchObject({
      warrantyUntil: yesterday,
      deliveredOn: today,
      openClaim: null,
    });
    const claim = await asPrincipal(both, (ctx) =>
      getWarrantyClaim(ctx, { entityId: ONE, claimId: id('found') }),
    );
    expect(answer.products.find((p) => p.serialNo === noOf(2))?.openClaim).toEqual({
      id: ids.found,
      claimNo: claim.claimNo,
    });
  });

  it('finds one by its serial number or its name, among however many there are', async () => {
    const accountId = worldOf(ONE).f.account;
    const found = async (q: string) =>
      (await products(both, { accountId, q })).products.map((p) => p.serialNo).sort();
    expect(await found(noOf(3).toLowerCase())).toEqual([noOf(3)]);
    const name = (await products(both, { accountId })).products[0]?.itemName ?? '';
    expect((await found(name.toUpperCase())).length).toBeGreaterThan(3);
    expect(await found(`${noOf(3)}%`)).toEqual([]);

    // More than are listed, the one looked for last of them all.
    const many = Array.from({ length: CUSTOMER_PRODUCT_LIMIT + 1 }, (_, n) => ({
      id: newId(),
      serial_no: `${noOf(500)}-${String(n).padStart(3, '0')}`,
    }));
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`insert into serials (id, entity_id, item_id, serial_no, state, account_id, delivered_at,
                                      warranty_until, created_by)
          select x.id, ${ONE}, ${pump}, x.serial_no, 'with_customer', ${accountId},
                 now() - interval '900 days' - x.n * interval '1 hour', null, ${exec.id}
            from unnest(${many.map((x) => x.id)}::uuid[], ${many.map((x) => x.serial_no)}::text[])
                 with ordinality as x(id, serial_no, n)`;
      }),
    );
    try {
      const last = many.at(-1)?.serial_no ?? '';
      const first = await products(both, { accountId });
      expect(first.more).toBe(true);
      expect(first.products).toHaveLength(CUSTOMER_PRODUCT_LIMIT);
      expect(first.products.some((p) => p.serialNo === last)).toBe(false);
      const searched = await products(both, { accountId, q: last });
      expect(searched).toMatchObject({ more: false, products: [{ serialNo: last }] });
      // As many as before: the search does not end a list that has more.
      expect((await products(both, { accountId, q: noOf(500) })).more).toBe(true);
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from serials where id = any(${many.map((x) => x.id)}::uuid[])`;
        }),
      );
    }
  });

  it('refuses the products the command that finds the failed one refuses', async () => {
    const claimId = id('unknown');
    for (const [n, reason] of [
      [7, 'warranty_expired'],
      [8, 'warranty_expired'],
      [2, 'warranty_claim_open'],
    ] as const) {
      await expect(
        step(identifyWarrantySerial, ONE, claimId, { serialId: await serialId(n) }),
      ).rejects.toMatchObject({ details: { reason } });
    }
    await expect(
      step(identifyWarrantySerial, ONE, claimId, { serialId: await serialId(6) }),
    ).resolves.toMatchObject({ state: 'serial_identified' });
  });

  it('answers a customer without products, and one of two companies in both', async () => {
    expect(await products(both, { accountId: worldOf(TWO).f.account })).toEqual({
      accountId: worldOf(TWO).f.account,
      entityIds: [TWO],
      products: [],
      more: false,
    });
    await asMigrator(
      (m) => m`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${worldOf(ONE).f.account}, ${TWO}, ${exec.id})`,
    );
    const answer = await products(both, { accountId: worldOf(ONE).f.account });
    expect(answer.entityIds).toEqual([ONE, TWO]);
    expect(new Set(answer.products.map((p) => p.entityId))).toEqual(new Set([ONE]));
    const second = await products(both, { entityId: TWO, accountId: worldOf(ONE).f.account });
    expect(second).toMatchObject({ entityIds: [TWO], products: [] });
  });
});

describe('a claim’s log', () => {
  it('says what is recorded with its time, and the delivery the product came with', async () => {
    const answer = await log(both, id('settled'));
    expect(answer.steps.map((s) => s.kind)).toEqual([
      'raised',
      'replacement_given',
      'faulty_back',
      'sent_to_vendor',
      'settled',
    ]);
    const times = answer.steps.map((s) => s.at);
    expect(times).toEqual([...times].sort());
    const [d] = await asMigrator(
      (m) => m<{ no: number; so: string }[]>`
        select d.dispatch_no as no, so.so_no as so from dispatches d
          join sales_orders so on so.id = d.sales_order_id where d.id = ${id('delivery')}`,
    );
    expect(answer.delivery).toMatchObject({
      dispatchId: ids.delivery,
      dispatchNo: d?.no,
      salesOrderId: ids.order,
      soNo: d?.so,
    });
  });

  it('ends where the claim stands, and names no delivery while the product is not known', async () => {
    expect(await log(worldOf(TWO).manager, id('two'), TWO)).toMatchObject({
      steps: [{ kind: 'raised' }],
      delivery: null,
    });
    expect((await log(both, id('turnedDown'))).steps.map((s) => s.kind)).toEqual([
      'raised',
      'turned_down',
    ]);
    expect((await log(both, id('sent'))).steps.map((s) => s.kind)).toEqual([
      'raised',
      'replacement_given',
      'faulty_back',
      'sent_to_vendor',
    ]);
  });

  it('keeps a live count blind: a counter is not told a movement of the counted bin', async () => {
    const w = worldOf(ONE);
    const store = await createTestPrincipal('store_manager', [ONE]);
    const count = await run<{ id: string }>(w.manager, startStockCount, {
      entityId: ONE,
      hubId: w.s.hub,
      scope: 'items',
      itemIds: [pump],
    });
    expect((await log(store, id('sent'))).steps.map((s) => s.kind)).toEqual(['raised']);
    expect((await log(w.manager, id('sent'))).steps).toHaveLength(4);
    await run(w.manager, cancelStockCount, { countId: count.id, cancelReason: 'Checked only' });
    expect((await log(store, id('sent'))).steps).toHaveLength(4);
  });
});

describe('nothing to show', () => {
  it('is an empty page, not an error', async () => {
    const who = await createTestPrincipal('inventory_manager', [4]);
    const none = await asMigrator(
      (m) =>
        m<
          { n: number }[]
        >`select count(*)::int as n from warranty_claims where entity_id = 4 and state = 'rma_raised'`,
    );
    const page = await list(who, { view: 'with_vendor' });
    if (none[0]?.n === 0) expect(page).toEqual({ items: [], nextCursor: null });
    await expect(products(who, { accountId: newId() })).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
