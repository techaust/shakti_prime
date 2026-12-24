import { newId, type Principal } from '@shakti/contracts';
import { withRequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  testPhone,
  tierId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { listSalesOrders, listSalesOrdersAcross } from '../../src/queries/sales/list-orders';
import { listQuotes, listQuotesAcross } from '../../src/queries/sales/list-quotes';
import { listOrdersWithoutPrices } from '../../src/queries/sales/orders-without-prices';

// The quotes and orders lists of several companies ("All companies"): a team lead reads their
// teams' of each company, as each company's own list shows them, and nobody else's list widens. The
// rows are inserted as they stand (their making has its own suites), named by the fy they carry.
const FY = '2097-98';
const LIST = newId();

const quotes: Record<string, string> = {};
const orders: Record<string, string> = {};
let lead: Principal;
let teams: Record<'one' | 'two', string>;

const twoTeams = () => ({
  entityTeams: [
    { entityId: 1, teamId: teams.one },
    { entityId: 2, teamId: teams.two },
  ],
});

/** A quote of a new lead of `who`, and the order made of it, `minute` minutes into the test's day. */
async function sale(name: string, who: Principal, entityId: number, minute: number) {
  const made = await withRequestContext(who, { entityIds: [entityId] }, (context) =>
    runCommand(
      createLead,
      { context, audit, outbox },
      {
        entityId,
        pipelineKey: 'farmer_pumps',
        contact: { name: 'Sales lists customer', phone: testPhone() },
        account: { type: 'farm' as const },
      },
    ),
  );
  const quote = newId();
  const order = newId();
  const at = new Date(Date.UTC(2026, 10, 2, 6, minute));
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id, price_list_id,
                 scheme, place_of_supply_state, supply_kind, valid_until, state, accepted_via,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
        values (${quote}, ${entityId}, ${`ACROSS/Q/${quote}`}, ${FY}, ${made.id}, ${made.account.id}, ${tierId('retail')}, ${LIST},
                'none', '08', 'intra', now() + interval '9 days', 'accepted', 'whatsapp_reply',
                0, 0, 0, 0, 0, 0, 0, ${who.id}, ${at})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, opportunity_id, account_id, account_type,
                 tier_id, place_of_supply_state, supply_kind, state,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
        values (${order}, ${entityId}, ${`ACROSS/SO/${order}`}, ${FY}, ${quote}, ${made.id}, ${made.account.id}, 'farm',
                ${tierId('retail')}, '08', 'intra', 'draft', 0, 0, 0, 0, 0, 0, 0, ${who.id}, ${at})`;
    }),
  );
  quotes[name] = quote;
  orders[name] = order;
}

/** A dealer's own order, its relationship with a person of a team; held for credit when asked. */
async function dealerOrder(
  name: string,
  entityId: number,
  teamId: string,
  minute: number,
  held: boolean,
) {
  const owner = await createTestPrincipal('tele_caller_lc', [entityId], { teamId });
  const dealer = newId();
  const order = newId();
  const at = new Date(Date.UTC(2026, 10, 2, 6, minute));
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${dealer}, 'dealer', 'Sales lists dealer', ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${dealer}, ${entityId}, ${owner.id}, ${teamId}, ${owner.id})`;
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, credit_held_at, credit_hold_reason, credit_hold_json,
                 subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by, created_at)
        values (${order}, ${entityId}, ${`ACROSS/SO/${order}`}, ${FY}, ${dealer}, 'dealer', ${tierId('dealer')},
                '08', 'intra', 'draft', ${held ? at : null}, ${held ? 'credit_limit_missing' : null},
                ${held ? tx.json({}) : null}, 0, 0, 0, 0, 0, 0, 0, ${owner.id}, ${at})`;
    }),
  );
  orders[name] = order;
}

const removeRows = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from sales_orders where fy = ${FY}`;
      await tx`delete from quotes where fy = ${FY}`;
    }),
  );

beforeAll(async () => {
  await removeRows();
  teams = {
    one: await createTestTeam(1, 'sales lists team 1'),
    two: await createTestTeam(2, 'sales lists team 2'),
  };
  const other = {
    one: await createTestTeam(1, 'sales lists other team 1'),
    two: await createTestTeam(2, 'sales lists other team 2'),
  };
  const caller = (entityId: number, teamId: string) =>
    createTestPrincipal('tele_caller_cc', [entityId], { teamId });
  lead = await createTestPrincipal('sales_team_lead', [1, 2], twoTeams());
  await sale('team1', await caller(1, teams.one), 1, 1);
  await sale('other1', await caller(1, other.one), 1, 2);
  await sale('team2', await caller(2, teams.two), 2, 3);
  await sale('mine1', lead, 1, 4);
  await sale('other2', await caller(2, other.two), 2, 5);
  await dealerOrder('dealer1', 1, teams.one, 6, true);
  await dealerOrder('dealer2', 2, teams.two, 7, false);
  await dealerOrder('heldOther2', 2, other.two, 8, true);
  await dealerOrder('held2', 2, teams.two, 9, true);
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

const named = (rows: Record<string, string>, ids: readonly string[]) =>
  ids.flatMap((id) => Object.keys(rows).filter((name) => rows[name] === id));

interface Page {
  items: { id: string }[];
  nextCursor: string | null;
}

/** Every page of a list, by the names of this file's rows, newest first. */
async function names(
  rows: Record<string, string>,
  page: (cursor: { cursor?: string }) => Promise<Page>,
): Promise<string[]> {
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const next = await page(cursor === undefined ? {} : { cursor });
    ids.push(...next.items.map((r) => r.id));
    cursor = next.nextCursor ?? undefined;
  } while (cursor !== undefined);
  expect(new Set(ids).size).toBe(ids.length);
  return named(rows, ids);
}

const allQuotes = (who: Principal, options: object = {}) =>
  names(quotes, (cursor) =>
    listQuotesAcross(who, (scope, fn) => withRequestContext(who, scope, fn), {
      limit: 100,
      ...options,
      ...cursor,
    }),
  );
const allOrders = (who: Principal, options: object = {}) =>
  names(orders, (cursor) =>
    listSalesOrdersAcross(who, (scope, fn) => withRequestContext(who, scope, fn), {
      limit: 100,
      ...options,
      ...cursor,
    }),
  );

describe('the quotes and orders lists of several companies (All companies)', () => {
  it('show a team lead their teams’ rows of every company, as each company’s own list does', async () => {
    expect(await allQuotes(lead)).toEqual(['mine1', 'team2', 'team1']);
    expect(await allOrders(lead)).toEqual([
      'held2',
      'dealer2',
      'dealer1',
      'mine1',
      'team2',
      'team1',
    ]);
    expect(await allQuotes(lead, { entityId: 1 })).toEqual(['mine1', 'team1']);
    expect(await allQuotes(lead, { entityId: 2 })).toEqual(['team2']);
    expect(await allOrders(lead, { entityId: 1 })).toEqual(['dealer1', 'mine1', 'team1']);
    expect(await allOrders(lead, { entityId: 2 })).toEqual(['held2', 'dealer2', 'team2']);
    // The policies stay as they were: one read for several companies carries no team.
    const one = await withRequestContext(lead, {}, async (ctx) => ({
      quotes: await listQuotes(ctx, { limit: 100 }),
      orders: await listSalesOrders(ctx, { limit: 100 }),
    }));
    expect(
      named(
        quotes,
        one.quotes.items.map((r) => r.id),
      ),
    ).toEqual(['mine1']);
    expect(
      named(
        orders,
        one.orders.items.map((r) => r.id),
      ),
    ).toEqual(['mine1']);
  });

  it('page over the companies with no row missed or repeated', async () => {
    for (const limit of [1, 2, 3]) {
      expect(await allQuotes(lead, { limit })).toEqual(['mine1', 'team2', 'team1']);
      expect(await allOrders(lead, { limit })).toEqual([
        'held2',
        'dealer2',
        'dealer1',
        'mine1',
        'team2',
        'team1',
      ]);
    }
  });

  it('list the orders held for credit alone, whatever state is asked for beside it', async () => {
    expect(await allOrders(lead, { heldForCredit: true })).toEqual(['held2', 'dealer1']);
    expect(await allOrders(lead, { heldForCredit: true, limit: 1 })).toEqual(['held2', 'dealer1']);
    expect(await allOrders(lead, { heldForCredit: true, state: 'confirmed' })).toEqual([
      'held2',
      'dealer1',
    ]);
    // A held order is a draft still, so it is among those not confirmed yet.
    expect(await allOrders(lead, { state: 'draft', entityId: 1 })).toEqual([
      'dealer1',
      'mine1',
      'team1',
    ]);
    // By number too, with the candidates taken among the drafts.
    const number = `ACROSS/SO/${orders.held2 ?? ''}`;
    expect(await allOrders(lead, { heldForCredit: true, q: number })).toEqual(['held2']);
    expect(
      await allOrders(lead, { heldForCredit: true, q: `ACROSS/SO/${orders.dealer2 ?? ''}` }),
    ).toEqual([]);
  });

  it('widen nothing for the other roles', async () => {
    // Own scope stays one's own, whatever teams the person is in.
    for (const role of ['tele_caller_cc', 'tele_caller_lc', 'store_manager'] as const) {
      const person = await createTestPrincipal(role, [1, 2], twoTeams());
      expect(await allQuotes(person), role).toEqual([]);
      expect(await allOrders(person), role).toEqual([]);
    }
    // No lead read: the quotes are refused, and no order is given with its amounts, a dealer's own
    // included. The orders come without them, every one of the companies.
    const stock = await createTestPrincipal('inventory_manager', [1, 2], twoTeams());
    await expect(allQuotes(stock)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await allOrders(stock)).toEqual([]);
    const plain = await asPrincipal(stock, (ctx) =>
      listOrdersWithoutPrices(ctx, { q: 'ACROSS/SO/', limit: 100 }),
    );
    expect(plain.items.map((o) => o.id)).toEqual(
      expect.arrayContaining(
        ['held2', 'heldOther2', 'dealer2', 'dealer1'].map((name) => orders[name]),
      ),
    );
    const hr = await createTestPrincipal('hr_admin', [1, 2], twoTeams());
    await expect(allQuotes(hr)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(allOrders(hr)).rejects.toMatchObject({ code: 'forbidden' });
    // A team lead of the same companies with other teams, and one of a single company.
    const stranger = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [{ entityId: 1, teamId: await createTestTeam(1, 'sales lists stranger') }],
    });
    expect(await allQuotes(stranger)).toEqual([]);
    expect(await allOrders(stranger)).toEqual([]);
    const oneCompany = await createTestPrincipal('sales_team_lead', [1], { teamId: teams.one });
    expect(await allQuotes(oneCompany)).toEqual(['mine1', 'team1']);
    expect(await allOrders(oneCompany)).toEqual(['dealer1', 'mine1', 'team1']);
    await expect(allOrders(oneCompany, { entityId: 2 })).rejects.toMatchObject({
      code: 'forbidden',
    });
    // Company scope: the companies' whole lists, in one read.
    for (const role of ['general_manager', 'accounts'] as const) {
      const person = await createTestPrincipal(role, [1, 2], twoTeams());
      let reads = 0;
      await listSalesOrdersAcross(
        person,
        (scope, fn) => {
          reads += 1;
          expect(scope.entityIds).toBeUndefined();
          return withRequestContext(person, scope, fn);
        },
        { limit: 100 },
      );
      expect(reads, role).toBe(1);
      expect([...(await allQuotes(person))].sort(), role).toEqual(Object.keys(quotes).sort());
      expect([...(await allOrders(person))].sort(), role).toEqual(Object.keys(orders).sort());
    }
  });
});
