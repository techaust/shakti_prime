import {
  newId,
  type DealerStandingPageDto,
  type ListDealerStandingsInput,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { homeCredit } from '../../src/queries/home/home';
import { listDealerStandings, readDealerStanding } from '../../src/queries/sales/dealer-standings';

// Dealer credit by how each dealer stands. This file's dealers carry a tag in their name and each
// read searches for it. Company 2 is entered by hand; company 4 has synced from Tally, for as long
// as this file runs.
const tag = testTag(8).toUpperCase();
const NOW = new Date('2026-11-20T06:00:00Z');
const E = 2;
const T = 4;

const dealers = {
  over: newId(),
  atLimit: newId(),
  onePaisa: newId(),
  late: newId(),
  lastDay: newId(),
  held: newId(),
  noLimit: newId(),
  noLimitOwesNone: newId(),
  neverEntered: newId(),
  both: newId(),
  tally: newId(),
  tallyMissing: newId(),
  put: newId(),
};
const farm = newId();
const connector = newId();
let exec: Principal;
let accounts: Principal;

const nameOf = (id: string) => Object.entries(dealers).find(([, v]) => v === id)?.[0] ?? id;

const clean = () =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const ids = [...Object.values(dealers), farm];
      await tx`delete from sales_orders where account_id = any (${ids}::uuid[])`;
      await tx`delete from dealer_terms where account_id = any (${ids}::uuid[])`;
      await tx`delete from dealer_outstanding where account_id = any (${ids}::uuid[])`;
      await tx`delete from customer_sites where account_id = any (${ids}::uuid[])`;
      await tx`delete from account_entities where account_id = any (${ids}::uuid[])`;
      await tx`delete from accounts where id = any (${ids}::uuid[])`;
      await tx`delete from tally_ledgers where connector_id = ${connector}`;
      await tx`delete from tally_vouchers where connector_id = ${connector}`;
      await tx`delete from tally_cursors where connector_id = ${connector}`;
      await tx`delete from tally_connectors where id = ${connector}`;
    }),
  );

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  accounts = await createTestPrincipal('accounts', [1, 2, 3, 4]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const [tier] = await tx<{ id: string }[]>`select id from price_tiers where code = 'dealer'`;
      await tx`set local session_replication_role = replica`;
      const account = async (id: string, name: string, companies: number[], archived = false) => {
        await tx`insert into accounts (id, type, name, archived_at, created_by)
                 values (${id}, ${id === farm ? 'farm' : 'dealer'}, ${`${tag} ${name}`}, ${archived ? NOW : null}, ${exec.id})`;
        for (const entity of companies) {
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
                   values (${newId()}, ${id}, ${entity}, ${exec.id}, ${exec.id})`;
        }
      };
      for (const [name, id] of Object.entries(dealers)) {
        const companies =
          name === 'both' ? [E, T] : name === 'tally' || name === 'tallyMissing' ? [T] : [E];
        await account(id, name, companies, name === 'put');
      }
      await account(farm, 'farm', [E]);
      const terms = (id: string, limit: string | null, days: number | null, of = E, at = NOW) =>
        tx`insert into dealer_terms (id, entity_id, account_id, credit_limit, credit_days, created_at, created_by)
           values (${newId()}, ${of}, ${id}, ${limit}, ${days}, ${at}, ${exec.id})`;
      const owes = (
        id: string,
        amount: string,
        invoice: string | null = null,
        of = E,
        asOf = '2026-11-18',
      ) =>
        tx`insert into dealer_outstanding (id, entity_id, account_id, outstanding, oldest_unpaid_invoice_date,
             oldest_unpaid_invoice_no, as_of, entered_by)
           values (${newId()}, ${of}, ${id}, ${amount}, ${invoice}, ${invoice === null ? null : 'INV/7'}, ${asOf}, ${accounts.id})`;
      const order = (id: string, state: string, total: string, heldAt: string | null = null) =>
        tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
             place_of_supply_state, supply_kind, state, confirmed_at, confirmed_by, cancel_reason, credit_held_at, credit_hold_reason,
             credit_hold_json, subtotal, cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
           values (${newId()}, ${E}, ${`${tag}/${newId()}`}, '2026-27', ${id}, 'dealer', ${tier?.id ?? null}, '08',
             'intra', ${state}, ${state === 'confirmed' ? new Date('2026-11-19T06:00:00Z') : null}, ${state === 'confirmed' ? exec.id : null}, ${state === 'cancelled' ? 'not needed' : null}, ${heldAt},
             ${heldAt === null ? null : 'credit_overdue'}, ${heldAt === null ? null : tx.json({})},
             ${total}, 0, 0, 0, 0, 0, ${total}, ${exec.id})`;
      // Its newest limit counts, and its confirmed order is on top of what it owes.
      await terms(dealers.over, '90000.00', 30, E, new Date('2026-10-01T00:00:00Z'));
      await terms(dealers.over, '1000.00', 30);
      await owes(dealers.over, '1.00', null, E, '2026-11-01');
      await owes(dealers.over, '900.00');
      await order(dealers.over, 'confirmed', '350.25');
      await order(dealers.over, 'cancelled', '5000.00');
      await terms(dealers.atLimit, '1000.00', 30);
      await owes(dealers.atLimit, '1000.00');
      await terms(dealers.onePaisa, '1000.00', 30);
      await owes(dealers.onePaisa, '1000.01');
      // Thirty-one days old against thirty; and exactly thirty.
      await terms(dealers.late, '5000.00', 30);
      await owes(dealers.late, '10.00', '2026-10-20');
      await terms(dealers.lastDay, '5000.00', 30);
      await owes(dealers.lastDay, '10.00', '2026-10-21');
      // Held for a debt that is paid by now, within its limit.
      await order(dealers.lastDay, 'draft', '100.00', '2026-11-13T06:00:00Z');
      await terms(dealers.held, '5000.00', 30);
      await order(dealers.held, 'draft', '700.00', '2026-11-12T06:00:00Z');
      await order(dealers.held, 'draft', '5800.00', '2026-11-10T06:00:00Z');
      await order(dealers.held, 'draft', '900.00');
      await order(dealers.held, 'cancelled', '1000.00', '2026-11-01T06:00:00Z');
      await owes(dealers.noLimit, '250.00', '2026-01-01');
      await owes(dealers.noLimitOwesNone, '0.00');
      await terms(dealers.put, '1.00', 1);
      await owes(dealers.put, '900.00', '2026-01-01');
      await terms(dealers.both, '100.00', 30);
      await owes(dealers.both, '150.00');
      await terms(dealers.both, '9000.00', 30, T);
      await owes(dealers.both, '150.00', null, T);
      await tx`insert into customer_sites (id, account_id, type, village, district, created_at, created_by) values
        (${newId()}, ${dealers.over}, 'factory', 'Chomu', 'Jaipur', '2026-01-02', ${exec.id}),
        (${newId()}, ${dealers.over}, 'factory', 'Sikar', 'Sikar', '2026-01-03', ${exec.id}),
        (${newId()}, ${dealers.over}, 'factory', null, null, '2026-01-01', ${exec.id}),
        (${newId()}, ${dealers.late}, 'factory', ' ', 'Alwar', '2026-01-01', ${exec.id})`;
      // Company 4's books: one dealer has a ledger there, with a figure typed before the sync.
      const company = `Dealer standings ${tag}`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connector}, ${company}, ${tx.json({ keyId: 'local', iv: 'aXY=', tag: 'dGFn', data: 'ZGF0YQ==' })}, 'ab12', ${exec.id})`;
      await tx`insert into tally_cursors (id, entity_id, tally_company, last_alter_id, connector_id)
        values (${newId()}, ${T}, ${company}, 9, ${connector})`;
      await terms(dealers.tally, '8000.00', 30, T);
      await owes(dealers.tally, '5.00', null, T);
      await terms(dealers.tallyMissing, '8000.00', 30, T);
      await owes(dealers.tallyMissing, '6.00', null, T);
      await tx`insert into tally_ledgers (id, entity_id, tally_company, connector_id, guid, alter_id, name, parent,
                 opening_balance, closing_balance, as_of, received_at, updated_at)
        values (${newId()}, ${T}, ${company}, ${connector}, ${newId()}, 1, ${`${tag} tally`}, 'Sundry Debtors',
                0, -8000.25, '2026-11-19', now(), now())`;
      await tx`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name,
                 voucher_no, voucher_date, party_name, amount, is_cancelled, is_optional, payload_json, state,
                 state_changed_at, received_at, updated_at)
        values (${newId()}, ${T}, ${company}, ${connector}, ${newId()}, 1, 'sales', 'Sales', 'T/1', '2026-10-01',
                ${`${tag} tally`}, 9000, false, false, '{}'::jsonb, 'received', now(), now(), now())`;
    }),
  );
});

afterAll(async () => {
  await clean();
  await closeDb();
});

const list = (who: Principal, input: ListDealerStandingsInput = {}) =>
  asPrincipal(who, (ctx) => listDealerStandings(ctx, { q: tag, ...input }, NOW));
const shown = (page: DealerStandingPageDto) => page.items.map((r) => nameOf(r.accountId));

/** Every row of a list, page after page. */
async function everyRow(who: Principal, input: ListDealerStandingsInput) {
  const rows: DealerStandingPageDto['items'] = [];
  let cursor: string | undefined;
  do {
    const page = await list(who, { ...input, ...(cursor === undefined ? {} : { cursor }) });
    rows.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return rows;
}

describe('the dealers who need a call', () => {
  it('are over the limit, past their days, held, or owing with no limit; never at the edge', async () => {
    const page = await list(accounts, { entityId: E });
    expect(Object.fromEntries(page.items.map((r) => [nameOf(r.accountId), r.reasons]))).toEqual({
      over: ['over_limit'],
      onePaisa: ['over_limit'],
      both: ['over_limit'],
      late: ['overdue'],
      held: ['order_held'],
      noLimit: ['no_limit'],
    });
    // Most over first, then the nearest to their limit; no limit last.
    expect(shown(page)).toEqual(['over', 'both', 'onePaisa', 'late', 'held', 'noLimit']);
    expect(page.counts).toEqual({ attention: 6, by_hand: 10, all: 10 });
  });

  it('carry every figure their row shows, worked out here', async () => {
    const page = await list(accounts, { entityId: E, view: 'all' });
    const row = (name: keyof typeof dealers) =>
      page.items.find((r) => r.accountId === dealers[name]);
    expect(row('over')).toEqual({
      entityId: E,
      accountId: dealers.over,
      name: `${tag} over`,
      town: 'Chomu',
      reasons: ['over_limit'],
      creditLimit: '1000.00',
      creditDays: 30,
      outstanding: '900.00',
      asOf: '2026-11-18',
      confirmedUnpaid: '350.25',
      exposure: '1250.25',
      left: null,
      overBy: '250.25',
      oldestUnpaidInvoiceNo: null,
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidAgeDays: null,
      lateDays: null,
      heldOrders: 0,
      readyOrders: 0,
      fromTally: false,
    });
    expect(row('atLimit')).toMatchObject({ reasons: [], left: '0.00', overBy: null });
    expect(row('onePaisa')).toMatchObject({ left: null, overBy: '0.01' });
    expect(row('late')).toMatchObject({ town: 'Alwar', oldestUnpaidAgeDays: 31, lateDays: 1 });
    expect(row('lastDay')).toMatchObject({ oldestUnpaidAgeDays: 30, lateDays: null, reasons: [] });
    expect(row('noLimit')).toMatchObject({ left: null, overBy: null, lateDays: null });
    expect(row('noLimitOwesNone')).toMatchObject({ reasons: [], outstanding: '0.00' });
    expect(row('neverEntered')).toMatchObject({ reasons: [], outstanding: null, asOf: null });
    // Judged today: an order the dues brought inside the limit can be confirmed, and needs no call.
    expect(row('held')).toMatchObject({ heldOrders: 2, readyOrders: 1, reasons: ['order_held'] });
    expect(row('lastDay')).toMatchObject({ heldOrders: 1, readyOrders: 1, reasons: [] });
    expect(row('put')).toBeUndefined();
  });

  it('take Tally’s figure where the company’s books hold them, and a typed one where not', async () => {
    const page = await list(accounts, { entityId: T, view: 'all', sort: byName('asc') });
    expect(
      page.items.map((r) => [nameOf(r.accountId), r.fromTally, r.outstanding, r.asOf, r.reasons]),
    ).toEqual([
      ['both', false, '150.00', '2026-11-18', []],
      ['tally', true, '8000.25', '2026-11-19', ['over_limit', 'overdue']],
      ['tallyMissing', false, '6.00', '2026-11-18', []],
    ]);
    expect(page.items[1]).toMatchObject({ oldestUnpaidInvoiceNo: 'T/1', lateDays: 20 });
    const byHand = await list(accounts, { entityId: T, view: 'by_hand' });
    expect(shown(byHand).sort()).toEqual(['both', 'tallyMissing']);
    expect(byHand.counts).toEqual({ attention: 1, by_hand: 2, all: 3 });
  });

  it('are one row a company for a dealer of two, and add up over the companies', async () => {
    const all = await everyRow(accounts, { view: 'all', limit: 100 });
    expect(
      all.filter((r) => r.accountId === dealers.both).map((r) => [r.entityId, r.reasons]),
    ).toEqual([
      [E, ['over_limit']],
      [T, []],
    ]);
    const page = await list(accounts);
    expect(page.counts).toEqual({ attention: 7, by_hand: 12, all: 13 });
  });

  it('are counted as Accounts’ home counts them, for the same request', async () => {
    const [home, rows] = await asPrincipal(accounts, async (ctx) => {
      const figures = await homeCredit(ctx, NOW);
      const every: DealerStandingPageDto['items'] = [];
      let cursor: string | undefined;
      do {
        const page = await listDealerStandings(
          ctx,
          { view: 'all', limit: 100, ...(cursor === undefined ? {} : { cursor }) },
          NOW,
        );
        every.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
      return [figures, every] as const;
    });
    expect(home).toHaveLength(4);
    for (const company of home) {
      const own = rows.filter((r) => r.entityId === company.entityId);
      expect({
        over: own.filter((r) => r.reasons.includes('over_limit')).length,
        late: own.filter((r) => r.reasons.includes('overdue')).length,
      }).toEqual({ over: company.dealersOverLimit, late: company.overdueInvoices });
    }
  });
});

const byName = (direction: 'asc' | 'desc') => ({ column: 'name', direction }) as const;

describe('the order and the pages', () => {
  it('lose no dealer and show none twice, in every order', async () => {
    for (const column of ['over', 'late', 'name'] as const) {
      for (const direction of ['asc', 'desc'] as const) {
        const sort = { column, direction };
        const whole = await list(accounts, { view: 'all', sort, limit: 100 });
        const paged = await everyRow(accounts, { view: 'all', sort, limit: 3 });
        expect(paged, `${column} ${direction}`).toEqual(whole.items);
        expect(paged).toHaveLength(13);
      }
    }
    const late = await list(accounts, { sort: { column: 'late', direction: 'desc' } });
    expect(shown(late).slice(0, 2)).toEqual(['tally', 'late']);
  });

  it('search a dealer by name, signs and all, and refuse a cursor of another order', async () => {
    expect(shown(await list(accounts, { q: `${tag} ATL`, view: 'all' }))).toEqual(['atLimit']);
    expect((await list(accounts, { q: `${tag}%late`, view: 'all' })).counts.all).toBe(0);
    const first = await list(accounts, { limit: 2 });
    await expect(
      list(accounts, { cursor: first.nextCursor ?? '', sort: byName('asc') }),
    ).rejects.toMatchObject({ code: 'validation_failed' });
    await expect(list(accounts, { cursor: 'x' })).rejects.toMatchObject({
      code: 'validation_failed',
    });
  });
});

describe('one dealer in one company', () => {
  const read = (who: Principal, accountId: string, entityId = E) =>
    asPrincipal(who, (ctx) => readDealerStanding(ctx, { entityId, accountId }, NOW));

  it('is the list’s row with the held orders and who entered the figure', async () => {
    const page = await list(accounts, { entityId: E, view: 'all' });
    const one = await read(accounts, dealers.held);
    const { held, enteredByName, ...row } = one;
    expect(row).toEqual(page.items.find((r) => r.accountId === dealers.held));
    expect(enteredByName).toBeNull();
    expect(held.map((o) => [o.total, o.heldAt, o.reason])).toEqual([
      // Neither is held for an unpaid invoice any more, as both were on the day.
      ['5800.00', '2026-11-10T06:00:00.000Z', 'credit_limit_exceeded'],
      ['700.00', '2026-11-12T06:00:00.000Z', null],
    ]);
    const typed = await read(accounts, dealers.over);
    expect(typed.enteredByName).not.toBeNull();
    // Tally's figure was entered by nobody, though one was typed before the sync.
    const tally = await read(accounts, dealers.tally, T);
    expect(tally).toMatchObject({ fromTally: true, enteredByName: null, overBy: '0.25' });
    // The same dealer stands differently in its other company.
    expect((await read(accounts, dealers.both)).reasons).toEqual(['over_limit']);
    expect((await read(accounts, dealers.both, T)).reasons).toEqual([]);
  });

  it('is not found for a dealer of another company, a farmer or one put away', async () => {
    for (const [id, company] of [
      [dealers.over, T],
      [farm, E],
      [dealers.put, E],
      [newId(), E],
    ] as const) {
      await expect(read(accounts, id, company)).rejects.toMatchObject({
        details: { reason: 'account_missing' },
      });
    }
  });
});

describe('who reads the dealers’ credit', () => {
  it('is an Executive and Accounts, in their companies, and nobody else', async () => {
    const asks = [
      (who: Principal) => list(who, { entityId: E }),
      (who: Principal) =>
        asPrincipal(who, (ctx) =>
          readDealerStanding(ctx, { entityId: E, accountId: dealers.over }, NOW),
        ),
    ];
    for (const ask of asks) {
      await ask(exec);
      await ask(await createTestPrincipal('accounts', [E]));
      const others = [
        ...(await Promise.all(
          (
            [
              'general_manager',
              'sales_team_lead',
              'tele_caller_cc',
              'tele_caller_lc',
              'store_manager',
              'inventory_manager',
              'project_manager',
              'field_engineer',
              'hr_admin',
            ] as const
          ).map((role) => createTestPrincipal(role, [E])),
        )),
        // Accounts of another company.
        await createTestPrincipal('accounts', [1]),
        // The grant at a team's scope is not the company's.
        {
          ...accounts,
          permissions: [{ key: 'sales.credit.write', scope: 'team' }],
        } satisfies Principal,
        await createTestVoicePrincipal('accounts', [E]),
        { ...principalFor('agent:sizing', [E]), permissions: accounts.permissions },
      ];
      for (const who of others) {
        await expect(ask(who), who.roleKey).rejects.toMatchObject({ code: 'forbidden' });
      }
    }
  });
});
