import {
  newId,
  type IncentivePayeePageDto,
  type IncentivePayeeWaitDto,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { confirmIncentiveMonth } from '../../src/commands/hr/incentives';
import { toPaise } from '../../src/money/paise';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  listIncentivePayees,
  readIncentiveMonthSummary,
  readIncentiveStatement,
  readOwnIncentiveLines,
} from '../../src/queries/hr/incentives';

/**
 * A company's month of incentives (docs/runs/phase7/vs-people.md point 19, read 16): the month in one
 * line, its people and its partners by name, and what each waits for. Every total is the
 * statements'; an order is counted, never named nor its customer. Company 2's months of 1986, this
 * file's own and removed at the end; every amount is a synthetic test value.
 */

const E = 2;
const OTHER = 1;
const TAG = testTag(8);
const MONTH = '1986-05';
const BEFORE = '1986-04';

let hr: Principal;
let anna: string;
let bela: string;
let chand: string;
let partner: string;
const [onMonth, onOrder, onKw] = [newId(), newId(), newId()];
const customers = `Customer ${TAG}`;
const orderNos: string[] = [];

async function user(role: RoleKey, name: string): Promise<string> {
  return (await createTestUser([{ entityId: E, roleKey: role }], { name: `${name} ${TAG}` })).id;
}

interface Line {
  who: { user: string } | { partner: string };
  amount: string;
  month?: string;
  outcome?: string;
  /** The rule paid when the month is confirmed, else by the order's payment. */
  byMonth?: boolean;
  /** The kW rule instead of the orders one, both paid by the order's payment. */
  kw?: boolean;
  order?: string;
  /** The movements after the accrual, in order. */
  then?: ('release' | 'withdraw' | 'cancel')[];
}

const STATE = { release: 'released', withdraw: 'withdrawn', cancel: 'cancelled' } as const;

/** An accrual with its movements, written as the table owner with the guards set aside. */
async function accrual(line: Line): Promise<void> {
  const id = newId();
  const userId = 'user' in line.who ? line.who.user : null;
  const partnerId = 'partner' in line.who ? line.who.partner : null;
  const rule =
    partnerId !== null ? null : line.byMonth === true ? onMonth : line.kw === true ? onKw : onOrder;
  const metric = line.byMonth === true ? 'calls' : line.kw === true ? 'kw' : 'orders';
  const commission = partnerId === null ? null : newId();
  const order = line.order ?? null;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id,
                 partner_id, commission_accrual_id, rule_id, month, metric, measure, sales_order_id,
                 amount, created_by)
               values (${id}, ${E}, 0, 'accrue', 'accrued', ${line.outcome ?? 'earned'}, ${userId},
                       ${partnerId}, ${commission}, ${rule}, ${`${line.month ?? MONTH}-01`},
                       ${rule === null ? null : metric},
                       ${rule === null ? null : 10}, ${order}, ${line.amount}, ${hr.id})`;
      for (const [i, kind] of (line.then ?? []).entries()) {
        await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id,
                   partner_id, commission_accrual_id, rule_id, sales_order_id, amount, reason,
                   created_by)
                 values (${newId()}, ${E}, ${id}, ${i + 1}, ${kind}, ${STATE[kind]}, ${userId},
                         ${partnerId}, ${commission}, ${rule}, ${order}, ${line.amount},
                         ${kind === 'cancel' ? 'Test cancel' : null}, ${hr.id})`;
      }
    }),
  );
}

async function order(): Promise<string> {
  const [id, account] = [newId(), newId()];
  const soNo = `IP/${TAG}/${String(orderNos.length + 1)}`;
  orderNos.push(soNo);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into accounts (id, type, name, created_by)
               values (${account}, 'dealer', ${customers}, ${hr.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                 round_off, grand_total, confirmed_at, confirmed_by, created_by)
               values (${id}, ${E}, ${soNo}, '1986-87', ${account}, 'dealer', ${newId()}, '08', 'intra',
                       'confirmed', 777, 0, 0, 0, 0, 0, 777, '1986-05-10', ${hr.id}, ${hr.id})`;
    }),
  );
  return id;
}

async function removeOwn(): Promise<void> {
  const months = [`${MONTH}-01`, `${BEFORE}-01`];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from incentive_accruals a
                where a.entity_id = ${E}
                  and (a.month = any (${months}::date[])
                       or exists (select 1 from incentive_accruals x
                                   where x.id = a.accrual_id and x.month = any (${months}::date[])))`;
      await tx`delete from incentive_closes
                where entity_id = ${E} and month = any (${months}::date[])`;
      await tx`delete from incentive_rules
                where entity_id = ${E} and effective_from = '1986-01-01'`;
      await tx`delete from sales_orders where entity_id = ${E} and fy = '1986-87'`;
    }),
  );
}

const summary = (who: Principal, month = MONTH) =>
  asPrincipal(who, (ctx) => readIncentiveMonthSummary(ctx, { entityId: E, month }));

const payees = (
  who: Principal,
  kind: 'person' | 'partner',
  extra: Record<string, unknown> = {},
): Promise<IncentivePayeePageDto> =>
  asPrincipal(who, (ctx) =>
    listIncentivePayees(ctx, { entityId: E, month: MONTH, kind, ...extra }),
  );

beforeAll(async () => {
  hr = await createTestPrincipal('hr_admin', [E], { id: await user('hr_admin', 'Pay HR') });
  await removeOwn();
  // Two of one name, told apart by their ids over a page's end.
  anna = await user('tele_caller_lc', 'Payee Anna');
  bela = await user('tele_caller_lc', 'Payee Bela');
  chand = await user('tele_caller_lc', 'payee Bela');
  partner = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
               values (${partner}, 'dealer', ${`Partner ${TAG}`}, ${hr.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${partner}, ${E}, ${hr.id}, ${hr.id})`;
      await tx`set local session_replication_role = replica`;
      for (const [id, metric, releaseOn] of [
        [onMonth, 'calls', 'month_confirmed'],
        [onOrder, 'orders', 'order_paid'],
        [onKw, 'kw', 'order_paid'],
      ] as const) {
        await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from,
                   mode, release_on, published_by)
                 values (${id}, ${E}, 'tele_caller_lc', ${metric},
                         (select coalesce(max(version), 0) + 1 from incentive_rules
                           where entity_id = ${E} and role_key = 'tele_caller_lc'
                             and metric = ${metric}), '1986-01-01', 'flat', ${releaseOn}, ${hr.id})`;
      }
      for (const month of [BEFORE, MONTH]) {
        await tx`insert into incentive_closes (id, entity_id, month, closed_by)
                 values (${newId()}, ${E}, ${`${month}-01`}, ${hr.id})`;
      }
    }),
  );
  const [first, second, third] = [await order(), await order(), await order()];
  const [a, b, c] = [{ user: anna }, { user: bela }, { user: chand }];
  await accrual({ who: a, amount: '100.10', byMonth: true });
  await accrual({ who: a, amount: '50.00', order: first });
  await accrual({ who: a, amount: '25.00', order: second });
  await accrual({ who: a, amount: '20.00', order: second, kw: true });
  // Paid; paid and owing again; cancelled, which counts for nothing; and a month under target.
  await accrual({ who: b, amount: '40.00', order: first, then: ['release'] });
  await accrual({ who: b, amount: '30.00', order: third, then: ['release', 'withdraw'] });
  await accrual({ who: b, amount: '99.00', order: second, then: ['cancel'] });
  await accrual({ who: c, amount: '0.00', byMonth: true, outcome: 'below_slab' });
  await accrual({ who: { partner }, amount: '500.00', order: first });
  await accrual({ who: a, amount: '10.00', month: BEFORE, byMonth: true, then: ['release'] });
});

afterAll(async () => {
  await removeOwn();
  await closeDb();
});

describe('listIncentivePayees', () => {
  it('lists the people by name with what each waits for, over the pages', async () => {
    const rows: IncentivePayeeWaitDto[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 9; i += 1) {
      const page: IncentivePayeePageDto = await payees(hr, 'person', {
        limit: 1,
        ...(cursor === null ? {} : { cursor }),
      });
      expect(page.count).toBe(3);
      rows.push(...page.rows);
      cursor = page.nextCursor;
      if (cursor === null) break;
    }
    expect(rows.map((r) => r.id)).toEqual([anna, ...[bela, chand].sort()]);
    const row = (id: string) => rows.find((r) => r.id === id);
    expect(row(anna)).toMatchObject({
      name: `Payee Anna ${TAG}`,
      totals: { earned: '195.10', released: '0.00', waiting: '195.10', withdrawn: '0.00' },
      // The second order pays two of her lines, and is one order.
      waitsFor: { month: true, orders: 2, settled: 0 },
    });
    // Taken back when its order owed again: in no figure of what waits, so nothing is waited for.
    expect(row(bela)?.totals).toMatchObject({ waiting: '0.00', withdrawn: '30.00' });
    expect(row(bela)?.waitsFor).toEqual({ month: false, orders: 0, settled: 0 });
    expect(row(chand)?.waitsFor).toEqual({ month: false, orders: 0, settled: 0 });
  });

  it('gives each the totals of their own statement', async () => {
    for (const [kind, id] of [
      ['person', anna],
      ['person', bela],
      ['person', chand],
      ['partner', partner],
    ] as const) {
      const row = (await payees(hr, kind)).rows.find((r) => r.id === id);
      const statement = await asPrincipal(hr, (ctx) =>
        readIncentiveStatement(ctx, { entityId: E, month: MONTH, payeeKind: kind, payeeId: id }),
      );
      expect(row?.totals).toEqual(statement.totals);
    }
  });

  it('lists the partners apart, and finds by part of a name', async () => {
    const partners = await payees(hr, 'partner');
    expect(partners.rows).toMatchObject([
      { id: partner, name: `Partner ${TAG}`, waitsFor: { month: false, orders: 1, settled: 0 } },
    ]);
    const found = await payees(hr, 'person', { q: 'BELA' });
    expect(found.count).toBe(2);
    expect(found.rows.map((r) => r.id).sort()).toEqual([bela, chand].sort());
  });

  it('names no order and no customer, nor what an order owes', async () => {
    const text = JSON.stringify([await payees(hr, 'person'), await payees(hr, 'partner')]);
    // The amount as an answer writes it: an id now and then holds three sevens.
    expect([customers, '777.00', ...orderNos].filter((x) => text.includes(x))).toEqual([]);
  });
});

describe('readIncentiveMonthSummary', () => {
  it('adds up what the payees’ rows say, with the month before beside it', async () => {
    const seen = await summary(hr);
    const rows = [...(await payees(hr, 'person')).rows, ...(await payees(hr, 'partner')).rows];
    const sum = (key: 'earned' | 'released' | 'waiting' | 'withdrawn') =>
      rows.reduce((total, r) => total + toPaise(r.totals[key]), 0n);
    for (const key of ['earned', 'released', 'waiting', 'withdrawn'] as const) {
      expect(toPaise(seen.totals[key])).toBe(sum(key));
    }
    expect(seen).toMatchObject({
      closed: true,
      confirmed: false,
      payees: { person: 3, partner: 1 },
      before: { month: BEFORE, totals: { earned: '10.00', released: '10.00' } },
      onConfirm: { people: 1, amount: '100.10' },
    });
    expect((await summary(hr, BEFORE)).before).toBeNull();
  });

  it('releases on confirming exactly what it said it would', async () => {
    const before = await summary(hr);
    await asPrincipal(hr, (context) =>
      runCommand(
        confirmIncentiveMonth,
        { context, audit, outbox },
        { entityId: E, month: MONTH, seen: before.onConfirm },
      ),
    );
    const after = await summary(hr);
    expect(after.confirmed).toBe(true);
    expect(toPaise(after.totals.released) - toPaise(before.totals.released)).toBe(
      toPaise(before.onConfirm.amount),
    );
    expect(after.onConfirm).toEqual({ people: 0, amount: '0.00' });
  });
});

describe('who reads them', () => {
  it('HR and the Executive alone, each in their own companies', async () => {
    const refused = (p: Promise<unknown>) =>
      p.then(
        () => 'answered',
        (e: unknown) => (e as { code?: string }).code,
      );
    for (const role of ['general_manager', 'accounts', 'tele_caller_lc'] as const) {
      const p = await createTestPrincipal(role, [E], { id: anna });
      expect(await refused(summary(p))).toBe('forbidden');
      expect(await refused(payees(p, 'person'))).toBe('forbidden');
    }
    expect(await refused(summary(await createTestPrincipal('hr_admin', [OTHER])))).toBe(
      'forbidden',
    );
    expect((await payees(await createTestPrincipal('executive', [E]), 'person')).count).toBe(3);
  });

  it('a person is told only whether they have a line, in the companies asked for', async () => {
    const any = async (id: string, entityIds: number[], role: RoleKey = 'tele_caller_lc') => {
      const p = await createTestPrincipal(role, entityIds, { id });
      return (await asPrincipal(p, (ctx) => readOwnIncentiveLines(ctx))).any;
    };
    expect(await any(anna, [E])).toBe(true);
    expect(await any(anna, [OTHER])).toBe(false);
    expect(await any(anna, [OTHER, E])).toBe(true);
    // HR reads everyone's, and is told of their own.
    expect(await any(hr.id, [E], 'hr_admin')).toBe(false);
  });
});
