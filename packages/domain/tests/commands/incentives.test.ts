import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  inLetters,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testTag,
  tierId,
  writeTeamHistory,
} from '@shakti/db/testing';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { waiveMilestone } from '../../src/commands/finance/milestones';
import {
  linkVoucher,
  reconcileVouchers,
  unlinkVoucher,
} from '../../src/commands/finance/reconciliation';
import { cancelIncentive, confirmIncentiveMonth } from '../../src/commands/hr/incentives';
import { closeIncentiveMonth } from '../../src/commands/hr/incentives-close';
import {
  cancelOrderIncentives,
  copyPartnerIncentive,
  releaseOrderIncentives,
  withdrawOrderIncentives,
} from '../../src/commands/hr/incentives-moves';
import {
  archiveIncentiveRule,
  publishIncentiveRule,
  resumeIncentiveRule,
} from '../../src/commands/hr/incentives-rules';
import { istCalendarDate } from '../../src/numbering/financial-year';
import {
  incentiveMonthsDue,
  listIncentiveMonth,
  listIncentiveMonths,
  listIncentivePayees,
  listIncentiveRules,
  readIncentiveStatement,
} from '../../src/queries/hr/incentives';
import { periodBounds } from '../../src/sales/targets';
import { readBefore, toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';
import { shownMatch } from '../shown-match';

// HR3 the incentive engine on real Postgres (docs/03-roadmap-appendix/phase5.md §8.3, §13): a
// month's close from R1's own figures, flat and stepped, once; an accrual released only by its
// confirming event (an order's Tally receipts through TC3's own link command, or HR confirming the
// month), once per event, withdrawn when the order owes again and cancelled with its order; a
// partner's commission copied once and released only when TC3 released it; HR's cancel by hand.
// Company 3's months of 1995 to 1997 are this file's own: its rules, orders and closes are dated
// into them as the table owner, and removed at the start. Every rate, target and amount is a synthetic test
// value, never a client figure: the engine ships with no rule (HR-3).

const E = 3;
const RUN = testTag(8);
const ROLE: StaffRoleKey = 'tele_caller_lc';

let exec: Principal;
let hr: Principal;
let hrOther: Principal;
let accounts: Principal;
let person: { id: string };
let colleague: { id: string };
let connectorId: string;
let team: string;
const COMPANY = `HR3 ${RUN}`;

const workers = (entityIds: number[] = [E]): Principal => ({
  ...principalFor('system:workers', entityIds),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

async function failure(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  entityIds: number[] = [E],
): Promise<{ code: string | undefined; reason: unknown }> {
  try {
    await executeCommand(principal, { entityIds }, command, input);
  } catch (e) {
    const err = e as { code?: string; details?: { reason?: unknown } };
    return { code: err.code, reason: err.details?.reason };
  }
  throw new Error('expected the call to fail');
}

/** Removes every incentive row of company 3's months of 1995 to 1997, this file's own. */
async function removeOwnMonths(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from incentive_accruals a
                where a.entity_id = ${E}
                  and (a.month between '1995-01-01' and '1997-12-01'
                       or exists (select 1 from incentive_accruals x
                                   where x.id = a.accrual_id
                                     and x.month between '1995-01-01' and '1997-12-01'))`;
      await tx`delete from incentive_closes
                where entity_id = ${E} and month between '1995-01-01' and '1997-12-01'`;
      await tx`delete from incentive_rule_slabs s using incentive_rules r
                where s.rule_id = r.id and r.entity_id = ${E}
                  and r.effective_from between '1996-01-01' and '1997-12-01'`;
      await tx`delete from incentive_rules
                where entity_id = ${E} and effective_from between '1996-01-01' and '1997-12-01'`;
    }),
  );
}

/** A rule of 1996 written as the table owner, its version the next of its role and metric. */
async function rule(
  month: string,
  options: {
    metric?: 'orders' | 'kw';
    mode?: 'flat' | 'stepped';
    releaseOn?: 'order_paid' | 'month_confirmed';
    slabs?: [string, string][];
  } = {},
): Promise<string> {
  const id = newId();
  const metric = options.metric ?? 'orders';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                 release_on, published_by)
        select ${id}, ${E}, ${ROLE}, ${metric}, coalesce(max(version), 0) + 1, ${`${month}-01`},
               ${options.mode ?? 'flat'}, ${options.releaseOn ?? 'order_paid'}, ${exec.id}
          from incentive_rules where entity_id = ${E} and role_key = ${ROLE} and metric = ${metric}`;
      for (const [fromPct, perUnit] of options.slabs ?? [
        ['50', '100.00'],
        ['100', '200.00'],
      ]) {
        await tx`insert into incentive_rule_slabs (id, entity_id, rule_id, from_pct, per_unit)
          values (${newId()}, ${E}, ${id}, ${fromPct}, ${perUnit})`;
      }
    }),
  );
  return id;
}

/**
 * A monthly caller target for the person, in force from the month, set as the month began in
 * India unless `setAt` says when.
 */
async function target(
  userId: string,
  month: string,
  metric: string,
  value: string,
  setAt = `${month}-01T00:00:00+05:30`,
) {
  await asMigrator(
    (
      m,
    ) => m`insert into targets (id, entity_id, scope, subject_id, team_id, metric, period, starts_on, value, set_by, set_at)
      values (${newId()}, ${E}, 'caller', ${userId}, ${team}, ${metric}, 'month', ${`${month}-01`}, ${value}, ${exec.id}, ${setAt})`,
  );
}

interface OrderMade {
  id: string;
  soNo: string;
  advance: string;
  balance: string;
}

/**
 * An order of ₹10,000 confirmed by `by` on `day` with an advance of ₹6,000 due and a balance of
 * ₹4,000, of a dealer of company 3; on the lead given, for kW.
 */
async function order(
  by: string,
  day: string,
  opportunityId: string | null = null,
  accountId?: string,
): Promise<OrderMade> {
  const id = newId();
  const soNo = `HR3/SO/${RUN}/${inLetters(id.slice(-6))}`.toUpperCase();
  const [advance, balance] = [newId(), newId()];
  const account = accountId ?? newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (accountId === undefined) {
        await tx`insert into accounts (id, type, name, created_by)
          values (${account}, 'dealer', 'Incentive test dealer', ${exec.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${E}, ${exec.id}, ${exec.id})`;
      }
      // A lead's order names its quote; none is needed here, so the checks of keys are left off.
      await tx`set local session_replication_role = replica`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, quote_id, account_id, account_type, opportunity_id, tier_id,
                 place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total, round_off,
                 grand_total, confirmed_at, confirmed_by, created_by)
        values (${id}, ${E}, ${soNo}, '1996-97', ${opportunityId === null ? null : newId()}, ${account},
                'dealer', ${opportunityId}, ${tierId('dealer')}, '08', 'intra', 'confirmed', 10000, 0, 0, 0, 0, 0, 10000,
                ${`${day}T06:00:00Z`}, ${by}, ${by})`;
      await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount, due_rule,
                 due_days, state, due_on, created_by) values
        (${advance}, ${E}, ${id}, 1, 'advance', 'Advance', 6000, 'on_confirmation', null, 'due', ${day}, ${exec.id}),
        (${balance}, ${E}, ${id}, 2, 'balance', 'Balance', 4000, 'before_dispatch', null, 'pending', null, ${exec.id})`;
    }),
  );
  return { id, soNo, advance, balance };
}

/** A lead of a new customer with a rooftop sizing of `kw` made before its orders. */
async function lead(kw: number): Promise<{ opportunityId: string; accountId: string }> {
  const opportunityId = newId();
  const accountId = newId();
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${accountId}, 'dealer', 'Incentive test customer', ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${accountId}, ${E}, ${exec.id}, ${exec.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
        values (${opportunityId}, ${E}, ${accountId}, ${pipeline.id}, ${stageId(1, 1)}, ${exec.id}, ${exec.id})`;
      await tx`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json, in_bounds,
                 reasons_json, engine_version, created_by, created_at)
        values (${newId()}, ${E}, ${opportunityId}, 'rooftop', '{}'::jsonb,
                ${tx.json({ rooftop: { recommendedKwp: kw } })}, true, '[]'::jsonb, 'test', ${exec.id},
                '1995-06-01T00:00:00Z')`;
    }),
  );
  return { opportunityId, accountId };
}

let voucherNo = 0;
/** A Tally receipt or credit note of company 3 waiting in the review queue. */
async function voucher(type: 'receipt' | 'credit_note', amount: string): Promise<string> {
  const id = newId();
  voucherNo += 1;
  await asMigrator(
    (
      m,
    ) => m`insert into tally_vouchers (id, entity_id, tally_company, connector_id, guid, alter_id, type, type_name,
               voucher_no, voucher_date, amount, is_cancelled, is_optional, payload_json, state, state_changed_at,
               received_at, updated_at)
      values (${id}, ${E}, ${COMPANY}, ${connectorId}, ${`${RUN}-${String(voucherNo)}`}, ${voucherNo}, ${type},
              ${type}, ${`HR3/${String(voucherNo)}`}, '1996-08-01', ${amount}, false, false, '{}'::jsonb,
              'unlinked', now(), now(), now())`,
  );
  return id;
}

/** Accounts link a voucher to the order by hand (TC3's own command). */
async function link(voucherId: string, o: OrderMade): Promise<void> {
  await executeCommand(accounts, { entityIds: [E] }, linkVoucher, {
    entityId: E,
    voucherId,
    refType: 'sales_order',
    refId: o.id,
    shown: await shownMatch(voucherId, o.id),
  });
}

async function unlink(voucherId: string): Promise<void> {
  const [live] = await asMigrator(
    (m) => m<{ id: string }[]>`select app.recon_live_link(${voucherId}::uuid) as id`,
  );
  await executeCommand(accounts, { entityIds: [E] }, unlinkVoucher, {
    entityId: E,
    voucherId,
    linkId: live?.id ?? '',
  });
}

/** The ids of the order's events of a type, oldest first. */
async function events(o: OrderMade, type: string): Promise<string[]> {
  const rows = await asOutboxPublisher(
    (p) => p<{ id: string }[]>`
      select id from outbox_events where aggregate_id = ${o.id} and type = ${type} order by sequence`,
  );
  return rows.map((r) => r.id);
}

const deliver = (command: AnyCommand, o: OrderMade, eventId: string) =>
  executeCommand(workers(), { entityIds: [E] }, command, { entityId: E, orderId: o.id, eventId });

/** An accrual's rows in the ledger, oldest first. */
async function ledger(accrualId: string) {
  return asMigrator(
    (m) => m<{ kind: string; state: string; seq: number; amount: string; event: string | null }[]>`
      select kind, state, seq, amount::text as amount, released_on_event as event
        from incentive_accruals where id = ${accrualId} or accrual_id = ${accrualId} order by seq`,
  );
}

const stateOf = async (accrualId: string): Promise<string | undefined> =>
  (await ledger(accrualId)).at(-1)?.state;

/** The month's accruals of a person, as the close made them. */
async function accrualsOf(userId: string, month: string) {
  return asMigrator(
    (m) => m<
      {
        id: string;
        outcome: string;
        order: string | null;
        amount: string;
        measure: string | null;
        slab: string | null;
      }[]
    >`
      select id, outcome, sales_order_id as order, amount::text as amount, measure::text as measure,
             slab_pct::text as slab
        from incentive_accruals
       where entity_id = ${E} and user_id = ${userId} and month = ${`${month}-01`} and kind = 'accrue'
       order by amount, id`,
  );
}

const close = (month: string, who: Principal = workers()) =>
  executeCommand(who, { entityIds: [E] }, closeIncentiveMonth, { entityId: E, month });

/**
 * A referral partner's commission of ₹1 on the order, written straight, as S2 records it on `at`;
 * with `phone`, the partner's contact has it as their primary number.
 */
async function commission(
  o: OrderMade,
  options: { at?: string; phone?: string } = {},
): Promise<string> {
  const [partner, opportunity, ruleId, id] = [newId(), newId(), newId(), newId()];
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${partner}, 'referral_partner', 'Incentive test partner', ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${partner}, ${E}, ${exec.id}, ${exec.id})`;
      await tx`insert into referral_partners (account_id, code, created_by)
        values (${partner}, ${`HR${inLetters(partner.slice(-8))}`.slice(0, 12)}, ${exec.id})`;
      const [account] = await tx<{ account_id: string }[]>`
        select account_id from sales_orders where id = ${o.id}`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, created_by)
        values (${opportunity}, ${E}, ${account?.account_id ?? ''}, ${pipeline.id}, ${stageId(1, 1)}, ${exec.id}, ${exec.id})`;
      await tx`insert into commission_rules (id, partner_id, basis, amount, effective_from, created_by)
        values (${ruleId}, ${partner}, 'fixed', 1.00, '2098-04-01', ${exec.id})`;
      await tx`insert into commission_accruals (id, entity_id, partner_id, opportunity_id, sales_order_id,
                 commission_rule_id, basis, rate, measure, amount, created_by, created_at)
        values (${id}, ${E}, ${partner}, ${opportunity}, ${o.id}, ${ruleId}, 'fixed', 1.00, 1, 1.00,
                ${exec.id}, ${options.at ?? '1996-04-10T06:00:00Z'})`;
      if (options.phone !== undefined) {
        const contact = newId();
        await tx`insert into contacts (id, name, created_by) values (${contact}, 'Incentive test partner', ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${partner}, ${contact}, 'owner', ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${contact}, ${options.phone}, true, ${exec.id})`;
      }
    }),
  );
  return id;
}

/** The referral partner of a commission. */
async function partnerOf(commissionAccrualId: string): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ partner_id: string }[]>`
      select partner_id from commission_accruals where id = ${commissionAccrualId}`,
  );
  if (!row) throw new Error('no commission');
  return row.partner_id;
}

const copy = (commissionAccrualId: string) =>
  executeCommand(workers(), { entityIds: [E] }, copyPartnerIncentive, {
    entityId: E,
    commissionAccrualId,
    eventId: newId(),
  });

async function partnerCopy(commissionAccrualId: string): Promise<string> {
  const [row] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from incentive_accruals where commission_accrual_id = ${commissionAccrualId} and kind = 'accrue'`,
  );
  if (!row) throw new Error('no copy');
  return row.id;
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  hr = await createTestPrincipal('hr_admin', [1, 2, 3, 4]);
  hrOther = await createTestPrincipal('hr_admin', [1]);
  accounts = await createTestPrincipal('accounts', [E]);
  person = await createTestUser([{ entityId: E, roleKey: ROLE }], { name: 'Incentive person' });
  colleague = await createTestUser([{ entityId: E, roleKey: ROLE }], {
    name: 'Incentive colleague',
  });
  connectorId = newId();
  team = await createTestTeam(E, 'Incentive team');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into principals (id, kind, display_name) values (${connectorId}, 'system', ${COMPANY})`;
      await tx`insert into tally_connectors (id, name, key_sealed, key_hint, created_by)
        values (${connectorId}, ${COMPANY}, ${tx.json({ v: 1 })}, 'hr03', ${exec.id})`;
      await tx`insert into tally_connector_companies (connector_id, tally_company, entity_id, created_by)
        values (${connectorId}, ${COMPANY}, ${E}, ${exec.id})`;
    }),
  );
  await removeOwnMonths();
});

afterAll(closeDb);

describe("a month's close accrues exactly what the slab gives for R1's figures", () => {
  /** January's last order, confirmed at 00:30 on 1 February in India: February's. */
  let late: OrderMade;

  it('flat: the slab reached pays every order, one part per order', async () => {
    await rule('1996-01', { mode: 'flat' });
    await target(person.id, '1996-01', 'orders', '2');
    const orders = [
      await order(person.id, '1996-01-05'),
      await order(person.id, '1996-01-12'),
      await order(person.id, '1996-01-20'),
    ];
    // Confirmed in the next month in India (00:30 IST on 1 February): not January's.
    late = await order(person.id, '1996-01-31');
    await asMigrator(
      (m) => m`update sales_orders set confirmed_at = '1996-01-31T19:00:00Z' where id = ${late.id}`,
    );
    expect(await close('1996-01')).toMatchObject({ closed: true, released: 0 });
    const rows = await accrualsOf(person.id, '1996-01');
    expect(rows.map((r) => [r.outcome, r.amount, r.measure, r.slab])).toEqual([
      ['earned', '200.00', '1.000', '100.00'],
      ['earned', '200.00', '1.000', '100.00'],
      ['earned', '200.00', '1.000', '100.00'],
    ]);
    expect(rows.map((r) => r.order).sort()).toEqual(orders.map((o) => o.id).sort());
    // A colleague holding the role with no monthly target earns nothing, and the row says why.
    expect(
      (await accrualsOf(colleague.id, '1996-01')).map((r) => ({
        outcome: r.outcome,
        order: r.order,
        amount: r.amount,
        measure: r.measure,
        slab: r.slab,
      })),
    ).toEqual([
      {
        outcome: 'no_target',
        order: null,
        amount: '0.00',
        measure: null,
        slab: null,
      },
    ]);
  });

  it('stepped: each slab pays the orders inside it, the first ones first', async () => {
    await rule('1996-02', { mode: 'stepped' });
    await target(person.id, '1996-02', 'orders', '2');
    const first = await order(person.id, '1996-02-03');
    const second = await order(person.id, '1996-02-04');
    const third = await order(person.id, '1996-02-05');
    await close('1996-02');
    const rows = await accrualsOf(person.id, '1996-02');
    const byOrder = new Map(rows.map((r) => [r.order, r.amount]));
    // Four orders of a target of 2, in the order confirmed: the first reaches 50 % and pays
    // nothing below it; the second is inside the first slab; the others inside the second.
    expect([late, first, second, third].map((o) => byOrder.get(o.id))).toEqual([
      '0.00',
      '100.00',
      '200.00',
      '200.00',
    ]);
  });

  it('short of the first slab, or with no rule in force, accrues nothing', async () => {
    // No rule of 1995: December 1995 closes with nothing for the person.
    await order(person.id, '1995-12-10');
    expect(await close('1995-12')).toMatchObject({ closed: true });
    expect(await accrualsOf(person.id, '1995-12')).toEqual([]);
    // March 1996 under February's stepped rule, target 10: one order is 10 %.
    await target(person.id, '1996-03', 'orders', '10');
    await order(person.id, '1996-03-03');
    await close('1996-03');
    expect((await accrualsOf(person.id, '1996-03')).map((r) => [r.outcome, r.amount])).toEqual([
      ['below_slab', '0.00'],
    ]);
  });

  it('closes a month once, even with two runs at once, and never one not ended', async () => {
    expect(await close('1996-01')).toMatchObject({ closed: false, accruals: 0 });
    await order(person.id, '1996-07-03');
    await target(person.id, '1996-07', 'orders', '1');
    const both = await Promise.all([close('1996-07'), close('1996-07')]);
    expect(both.filter((b) => b.closed)).toHaveLength(1);
    expect(await accrualsOf(person.id, '1996-07')).toHaveLength(1);
    const thisMonth = istCalendarDate(new Date()).slice(0, 7);
    expect(
      await failure(workers(), closeIncentiveMonth, { entityId: E, month: thisMonth }),
    ).toEqual({ code: 'validation_failed', reason: 'incentive_month_open' });
  });

  it('pays somebody who changed team in the month exactly what it pays one who did not', async () => {
    const other = await createTestTeam(E, 'Incentive other team');
    const month = '1997-03';
    const paid: unknown[] = [];
    const people: string[] = [];
    for (const name of ['Incentive stayer', 'Incentive mover']) {
      const user = await createTestUser([{ entityId: E, roleKey: ROLE, teamId: team }], { name });
      people.push(user.id);
      await target(user.id, month, 'orders', '2');
      for (const day of ['03', '14', '25']) await order(user.id, `${month}-${day}`);
    }
    const [stayer, mover] = people as [string, string];
    await writeTeamHistory(stayer, E, [{ teamId: team, from: '1996-01-01T00:00:00Z' }]);
    await writeTeamHistory(mover, E, [
      { teamId: team, from: '1996-01-01T00:00:00Z' },
      { teamId: null, from: '1997-03-10T06:00:00Z' },
      { teamId: other, from: '1997-03-20T06:00:00Z' },
    ]);
    await close(month);
    for (const id of [stayer, mover]) {
      paid.push((await accrualsOf(id, month)).map((r) => [r.outcome, r.amount, r.measure, r.slab]));
    }
    expect(paid[0]).toHaveLength(3);
    expect(paid[1]).toEqual(paid[0]);
  });

  it("reads R1's figures: app.incentive_actuals() equals app.target_actuals(), orders and kW", async () => {
    // A lead of 3.275 kW with two orders (its kW counts once) and one of 2 kW, in June 1996.
    const a = await lead(3.275);
    const b = await lead(2);
    await order(person.id, '1996-06-02', a.opportunityId, a.accountId);
    await order(person.id, '1996-06-03', a.opportunityId, a.accountId);
    await order(person.id, '1996-06-04', b.opportunityId, b.accountId);
    const months = ['1996-06', istCalendarDate(new Date()).slice(0, 7)];
    const users = await asMigrator(
      (m) => m<{ user_id: string }[]>`select user_id from user_entity_roles where entity_id = ${E}`,
    );
    const ids = `{${users.map((u) => u.user_id).join(',')}}`;
    for (const month of months) {
      const { from, to } = periodBounds('month', `${month}-01`);
      const asR1 = await asPrincipal(exec, async ({ tx }) =>
        tx.execute(sql`select subject_id, calls_n, qualified_n, orders_n, kw_n::text as kw_n
                         from app.target_actuals(${E}::smallint, ${from.toISOString()}::timestamptz,
                                                 ${to.toISOString()}::timestamptz, ${ids}::uuid[])
                        order by subject_id`),
      );
      const asClose = (await asPrincipal(workers(), async ({ tx }) =>
        tx.execute(sql`select subject_id, calls_n, qualified_n, orders_n, kw_n::text as kw_n, orders
                         from app.incentive_actuals(${E}::smallint, ${from.toISOString()}::timestamptz,
                                                    ${to.toISOString()}::timestamptz, ${ids}::uuid[])
                        order by subject_id`),
      )) as unknown as {
        subject_id: string;
        orders_n: number;
        kw_n: string;
        orders: { orderId: string; kw: string }[];
      }[];
      expect(
        asClose.map((row) => {
          const figures: Partial<typeof row> = { ...row };
          delete figures.orders;
          return figures;
        }),
      ).toEqual(asR1);
      // The orders counted are R1's: their number and their kW's sum.
      for (const row of asClose) {
        expect(row.orders).toHaveLength(row.orders_n);
        // In thousandths, then to two decimals half-up, as R1 rounds its sum.
        const thousandths = row.orders.reduce((s, o) => s + Math.round(Number(o.kw) * 1000), 0);
        expect(Math.floor((thousandths + 5) / 10)).toBe(Math.round(Number(row.kw_n) * 100));
      }
    }
    const june = asR1Of(await kwOf(person.id, '1996-06'));
    expect(june).toEqual({ orders: 3, kw: '5.28' });
  });
});

async function kwOf(userId: string, month: string) {
  const { from, to } = periodBounds('month', `${month}-01`);
  const [row] = (await asPrincipal(workers(), async ({ tx }) =>
    tx.execute(sql`select orders_n, kw_n::text as kw_n
                     from app.incentive_actuals(${E}::smallint, ${from.toISOString()}::timestamptz,
                                                ${to.toISOString()}::timestamptz,
                                                ${`{${userId}}`}::uuid[])`),
  )) as unknown as { orders_n: number; kw_n: string }[];
  return row;
}

const asR1Of = (row: { orders_n: number; kw_n: string } | undefined) => ({
  orders: row?.orders_n,
  kw: row?.kw_n,
});

describe('an order part is released only by its order paid in full by receipts', () => {
  let paid: OrderMade;
  let credited: OrderMade;
  let cancelled: OrderMade;
  let partPaid: string;
  let partCredited: string;
  let partCancelled: string;
  let commissionPaid: string;
  let commissionCredited: string;

  beforeAll(async () => {
    await rule('1996-04', { mode: 'flat', slabs: [['0', '50.00']] });
    await target(person.id, '1996-04', 'orders', '3');
    paid = await order(person.id, '1996-04-02');
    credited = await order(person.id, '1996-04-03');
    cancelled = await order(person.id, '1996-04-04');
    commissionPaid = await commission(paid);
    commissionCredited = await commission(credited);
    await close('1996-04');
    const parts = new Map((await accrualsOf(person.id, '1996-04')).map((r) => [r.order, r.id]));
    partPaid = parts.get(paid.id) ?? '';
    partCredited = parts.get(credited.id) ?? '';
    partCancelled = parts.get(cancelled.id) ?? '';
  });

  it('accrues each order unreleased at the close', async () => {
    for (const part of [partPaid, partCredited, partCancelled]) {
      expect(await ledger(part)).toEqual([
        { kind: 'accrue', state: 'accrued', seq: 0, amount: '50.00', event: null },
      ]);
    }
  });

  it("copies a partner's commission once, released only when TC3 released it", async () => {
    expect(await copy(commissionPaid)).toEqual({ moved: 1 });
    expect(await copy(commissionPaid)).toEqual({ moved: 0 });
    await copy(commissionCredited);
    const copyPaid = await partnerCopy(commissionPaid);
    expect(await ledger(copyPaid)).toEqual([
      { kind: 'accrue', state: 'accrued', seq: 0, amount: '1.00', event: null },
    ]);
    // A release asked before the order is paid moves nothing.
    expect(await deliver(releaseOrderIncentives, paid, newId())).toEqual({ moved: 0 });
  });

  it('a receipt paying part of the order releases nothing; the one paying the rest does, once', async () => {
    await link(await voucher('receipt', '6000.00'), paid);
    expect(await events(paid, 'finance.order.paid')).toEqual([]);
    await link(await voucher('receipt', '4000.00'), paid);
    const [event] = await events(paid, 'finance.order.paid');
    if (event === undefined) throw new Error('no finance.order.paid');
    expect(await deliver(releaseOrderIncentives, paid, event)).toEqual({ moved: 2 });
    // The event delivered again changes nothing.
    expect(await deliver(releaseOrderIncentives, paid, event)).toEqual({ moved: 0 });
    expect((await ledger(partPaid)).map((r) => [r.kind, r.event])).toEqual([
      ['accrue', null],
      ['release', event],
    ]);
    expect(await stateOf(await partnerCopy(commissionPaid))).toBe('released');
    // The other orders' parts wait.
    expect(await stateOf(partCredited)).toBe('accrued');
  });

  it('an undone receipt withdraws them, and the next payment in full releases them again', async () => {
    const last = await voucher('receipt', '4000.00');
    // Paid again on top would be over the balance, so undo the earlier one first: unlink it.
    const [paidLink] = await asMigrator(
      (m) => m<{ voucher: string }[]>`
        select l.tally_voucher_id as voucher from reconciliation_links l
          join tally_vouchers v on v.id = l.tally_voucher_id
         where l.sales_order_id = ${paid.id} and v.amount = 4000 and l.reverses_id is null`,
    );
    await unlink(paidLink?.voucher ?? '');
    const [unpaid] = await events(paid, 'finance.order.unpaid');
    if (unpaid === undefined) throw new Error('no finance.order.unpaid');
    expect(await deliver(withdrawOrderIncentives, paid, unpaid)).toEqual({ moved: 2 });
    expect(await deliver(withdrawOrderIncentives, paid, unpaid)).toEqual({ moved: 0 });
    expect(await stateOf(partPaid)).toBe('withdrawn');
    expect(await stateOf(await partnerCopy(commissionPaid))).toBe('withdrawn');
    await link(last, paid);
    const paidAgain = (await events(paid, 'finance.order.paid')).at(-1) ?? '';
    expect(await deliver(releaseOrderIncentives, paid, paidAgain)).toEqual({ moved: 2 });
    expect((await ledger(partPaid)).map((r) => r.kind)).toEqual([
      'accrue',
      'release',
      'withdraw',
      'release',
    ]);
  });

  it('an order a credit note settled releases nothing, staff or partner', async () => {
    await link(await voucher('receipt', '9000.00'), credited);
    await link(await voucher('credit_note', '1000.00'), credited);
    expect(await events(credited, 'finance.order.paid')).toEqual([]);
    expect(await deliver(releaseOrderIncentives, credited, newId())).toEqual({ moved: 0 });
    expect(await stateOf(partCredited)).toBe('accrued');
    expect(await stateOf(await partnerCopy(commissionCredited))).toBe('accrued');
  });

  it("HR cancels with a reason the partner's accrual a credit note settled, and nothing else", async () => {
    const copyCredited = await partnerCopy(commissionCredited);
    expect(
      await failure(hr, cancelIncentive, {
        entityId: E,
        accrualId: partCredited,
        reason: 'Settled',
      }),
    ).toEqual({ code: 'conflict', reason: 'incentive_cancel_not_settled' });
    expect(
      await failure(hr, cancelIncentive, {
        entityId: E,
        accrualId: await partnerCopy(commissionPaid),
        reason: 'Paid',
      }),
    ).toEqual({ code: 'conflict', reason: 'incentive_accrual_transition_not_allowed' });
    // Denied without hr.incentive.manage, and for HR of another company.
    expect(
      await failure(accounts, cancelIncentive, {
        entityId: E,
        accrualId: copyCredited,
        reason: 'x',
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(
        hrOther,
        cancelIncentive,
        { entityId: E, accrualId: copyCredited, reason: 'x' },
        [1],
      ),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await executeCommand(hr, { entityIds: [E] }, cancelIncentive, {
        entityId: E,
        accrualId: copyCredited,
        reason: 'The partner agreed to the credit note',
      }),
    ).toEqual({ accrualId: copyCredited, entityId: E, state: 'cancelled' });
    const [row] = await asMigrator(
      (m) => m<{ reason: string }[]>`
        select reason from incentive_accruals where accrual_id = ${copyCredited} and kind = 'cancel'`,
    );
    expect(row?.reason).toBe('The partner agreed to the credit note');
  });

  it('a cancelled order cancels its part not released, and only its own', async () => {
    expect(await deliver(cancelOrderIncentives, cancelled, newId())).toEqual({ moved: 0 });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update sales_orders set state = 'cancelled', cancel_reason = 'Customer withdrew'
                  where id = ${cancelled.id}`;
      }),
    );
    expect(await deliver(cancelOrderIncentives, cancelled, newId())).toEqual({ moved: 1 });
    expect(await stateOf(partCancelled)).toBe('cancelled');
    expect(await stateOf(partCredited)).toBe('accrued');
    expect(await deliver(cancelOrderIncentives, cancelled, newId())).toEqual({ moved: 0 });
  });
});

describe("the statements, under each reader's own rights", () => {
  const asPerson = (): Principal => principalFor(ROLE, [E], { id: person.id });
  const read = <T>(who: Principal, query: (ctx: RequestContext) => Promise<T>): Promise<T> =>
    executeQuery(who, { entityIds: [E] }, query, { name: 'incentiveStatementTest' });

  it("HR reads the month's payees with what each earned, a page at a time", async () => {
    const months = await read(hr, (ctx) => listIncentiveMonths(ctx, { entityId: E }));
    expect(months.months.map((m) => m.month)).toEqual(
      expect.arrayContaining(['1996-04', '1996-01']),
    );
    const rows = [];
    let cursor: string | undefined;
    for (let i = 0; i < 500; i += 1) {
      const page = await read(hr, (ctx) =>
        listIncentiveMonth(ctx, {
          entityId: E,
          month: '1996-04',
          limit: 5,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
      rows.push(...page.rows);
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    // The paid order's part released, the credited one's waiting, the cancelled one's left out.
    expect(rows.find((r) => r.id === person.id)).toEqual({
      kind: 'person',
      id: person.id,
      name: 'Incentive person',
      leftOn: null,
      totals: { earned: '100.00', released: '50.00', waiting: '50.00', withdrawn: '0.00' },
    });
    expect(rows.filter((r) => r.kind === 'partner').length).toBeGreaterThanOrEqual(2);
  });

  it('says a person waits for no payment of an order a credit note settled', async () => {
    const page = await read(hr, (ctx) =>
      listIncentivePayees(ctx, {
        entityId: E,
        month: '1996-04',
        kind: 'person',
        q: 'Incentive person',
        limit: 50,
      }),
    );
    expect(page.rows.find((r) => r.id === person.id)).toMatchObject({
      totals: { earned: '100.00', released: '50.00', waiting: '50.00', withdrawn: '0.00' },
      waitsFor: { month: false, orders: 0, settled: 1 },
    });
  });

  it('a person reads only their own month and statement', async () => {
    const page = await read(asPerson(), (ctx) =>
      listIncentiveMonth(ctx, { entityId: E, month: '1996-04' }),
    );
    expect(page.rows.map((r) => r.id)).toEqual([person.id]);
    const own = await read(asPerson(), (ctx) =>
      readIncentiveStatement(ctx, {
        entityId: E,
        month: '1996-04',
        payeeKind: 'person',
        payeeId: person.id,
      }),
    );
    expect(own.payee).toMatchObject({ name: 'Incentive person', phone: null });
    expect(own.lines.map((l) => l.state).sort()).toEqual(['accrued', 'cancelled', 'released']);
    expect(own.lines.every((l) => l.metric === 'orders' && l.releaseOn === 'order_paid')).toBe(
      true,
    );
    expect(own.lines.every((l) => l.orderNo?.startsWith('HR3/SO/') === true)).toBe(true);
    // The credited order's part says a credit note settled it.
    expect(own.lines.filter((l) => l.settledByCreditNote)).toHaveLength(1);
    // A colleague's statement answers nothing to the person, not even a name.
    const theirs = await read(asPerson(), (ctx) =>
      readIncentiveStatement(ctx, {
        entityId: E,
        month: '1996-01',
        payeeKind: 'person',
        payeeId: colleague.id,
      }),
    );
    expect(theirs).toMatchObject({ lines: [], payee: { name: null } });
  });

  it("names a partner, with the phone's last four digits, only to HR", async () => {
    // Every person holding the role in company 3 is a payee of the month, so the partners may be
    // on a later page.
    let partner: { id: string } | undefined;
    let cursor: string | undefined;
    for (let i = 0; i < 50 && partner === undefined; i += 1) {
      const page = await read(hr, (ctx) =>
        listIncentiveMonth(ctx, {
          entityId: E,
          month: '1996-04',
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
      partner = page.rows.find((r) => r.kind === 'partner');
      if (page.nextCursor === null) break;
      cursor = page.nextCursor;
    }
    if (partner === undefined) throw new Error('no partner in the month');
    const statement = await read(hr, (ctx) =>
      readIncentiveStatement(ctx, {
        entityId: E,
        month: '1996-04',
        payeeKind: 'partner',
        payeeId: partner.id,
      }),
    );
    expect(statement.payee.name).toBe('Incentive test partner');
    expect(statement.lines.map((l) => l.metric)).toEqual([null]);
    const asPersonToo = await read(asPerson(), (ctx) =>
      readIncentiveStatement(ctx, {
        entityId: E,
        month: '1996-04',
        payeeKind: 'partner',
        payeeId: partner.id,
      }),
    );
    expect(asPersonToo).toMatchObject({ lines: [], payee: { name: null, phoneLast4: null } });
  });

  it('refuses a reader without hr.incentive.read, and a company outside the request', async () => {
    await expect(
      read(principalFor('agent:chief', [E]), (ctx) => listIncentiveMonths(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      executeQuery(
        hrOther,
        { entityIds: [1] },
        (ctx) => listIncentiveMonths(ctx, { entityId: E }),
        {
          name: 'incentiveStatementTest',
        },
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});

describe('a month HR confirms', () => {
  /** For a press refused before the month's incentives are read. */
  const UNREAD = { people: 0, amount: '0.00' };

  it("releases the month's accruals of a rule released then, once", async () => {
    await rule('1996-05', { mode: 'flat', releaseOn: 'month_confirmed', slabs: [['0', '25.00']] });
    await target(person.id, '1996-05', 'orders', '1');
    await order(person.id, '1996-05-02');
    expect(
      await failure(hr, confirmIncentiveMonth, { entityId: E, month: '1996-05', seen: UNREAD }),
    ).toEqual({
      code: 'validation_failed',
      reason: 'incentive_month_not_closed',
    });
    await close('1996-05');
    const [part] = await accrualsOf(person.id, '1996-05');
    // An order's payment never releases a part of a rule released when the month is confirmed.
    expect(await stateOf(part?.id ?? '')).toBe('accrued');
    // Denied without hr.incentive.manage, and for HR of another company.
    expect(
      await failure(accounts, confirmIncentiveMonth, {
        entityId: E,
        month: '1996-05',
        seen: UNREAD,
      }),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(
        hrOther,
        confirmIncentiveMonth,
        { entityId: E, month: '1996-05', seen: UNREAD },
        [1],
      ),
    ).toMatchObject({ code: 'forbidden' });
    // Every earned part of May in the company waits for HR: this person's, and those of the people
    // earlier runs of this file made, who still hold the role.
    const [waiting] = await asMigrator(
      (m) => m<{ n: number; people: number; amount: string }[]>`
        select count(*)::int as n, count(distinct coalesce(user_id, partner_id))::int as people,
               sum(amount)::numeric(14, 2)::text as amount
          from incentive_accruals
         where entity_id = ${E} and month = '1996-05-01' and kind = 'accrue' and outcome = 'earned'`,
    );
    expect(waiting?.n).toBeGreaterThanOrEqual(1);
    expect(
      await executeCommand(hr, { entityIds: [E] }, confirmIncentiveMonth, {
        entityId: E,
        month: '1996-05',
        seen: { people: waiting?.people ?? 0, amount: waiting?.amount ?? '0.00' },
      }),
    ).toEqual({ entityId: E, month: '1996-05', released: waiting?.n });
    expect(await stateOf(part?.id ?? '')).toBe('released');
    expect(
      await failure(hr, confirmIncentiveMonth, { entityId: E, month: '1996-05', seen: UNREAD }),
    ).toEqual({
      code: 'conflict',
      reason: 'incentive_month_confirmed',
    });
  });
});

describe('a month whose incentives changed since they were read (AGENTS.md §5)', () => {
  const MONTH = '1997-04';

  it('pays out what the page said, or nothing', async () => {
    await rule(MONTH, { mode: 'flat', releaseOn: 'month_confirmed', slabs: [['0', '25.00']] });
    const orders: OrderMade[] = [];
    for (const [who, count] of [
      [person.id, 2],
      [colleague.id, 1],
    ] as const) {
      await target(who, MONTH, 'orders', '1');
      for (let i = 0; i < count; i += 1) orders.push(await order(who, `${MONTH}-02`));
    }
    await close(MONTH);
    /** What waits for the confirmation, as HR reads the ledger. */
    const page = async (ctx: Pick<RequestContext, 'tx'>) => {
      const [row] = (await ctx.tx.execute(sql`
        select count(distinct a.user_id)::int as people, sum(a.amount)::numeric(14, 2)::text as amount
          from incentive_accruals a
         where a.entity_id = ${E} and a.month = ${`${MONTH}-01`}::date and a.kind = 'accrue'
           and a.outcome = 'earned'
           and not exists (select 1 from incentive_accruals x where x.accrual_id = a.id)`)) as unknown as {
        people: number;
        amount: string;
      }[];
      if (!row) throw new Error('nothing waits');
      return row;
    };
    const press = (seen: Awaited<ReturnType<typeof page>>) =>
      executeCommand(hr, { entityIds: [E] }, confirmIncentiveMonth, {
        entityId: E,
        month: MONTH,
        seen,
      });
    const withdraw = async (o: OrderMade | undefined) => {
      if (!o) throw new Error('no order');
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update sales_orders set state = 'cancelled', cancel_reason = 'Customer withdrew'
                    where id = ${o.id}`;
        }),
      );
      return {
        by: workers(),
        command: cancelOrderIncentives,
        input: { entityId: E, orderId: o.id, eventId: newId() },
      };
    };
    const seen = await readBefore(hr, page, await withdraw(orders[2]));
    const told = await toldOf(press(seen));
    expect(told).toMatchObject({
      changed: ['people', 'amount'],
      by: null,
      now: { people: seen.people - 1, amount: (Number(seen.amount) - 25).toFixed(2) },
    });
    expect(await stateOf((await accrualsOf(person.id, MONTH))[0]?.id ?? '')).toBe('accrued');
    // One more taken out as it is pressed: nothing is released.
    const change = await withdraw(orders[1]);
    const held = await heldCommand(change.by, change.command, change.input);
    const met = await meets(held, () => press(told.now as typeof seen));
    expect(met).toMatchObject({ waited: true, refused: 'concurrent_change' });
    const now = await asPrincipal(hr, page);
    expect(now).toEqual({ people: seen.people - 1, amount: (Number(seen.amount) - 50).toFixed(2) });
    await press(now);
    expect(await asPrincipal(hr, page).catch(() => null)).toEqual({ people: 0, amount: null });
    // The trail names the month, and keeps no amount the page showed.
    const trail = await asMigrator(
      (m) => m<{ input_json: object }[]>`
        select input_json from audit_logs
         where command = 'hr.incentive.confirm_month' and outcome = 'ok' and entity_id = ${E}
           and input_json ->> 'month' = ${MONTH}
         order by created_at desc limit 1`,
    );
    expect(trail.map((row) => row.input_json)).toEqual([{ entityId: E, month: MONTH }]);
  });
});

/** The Executive lets a milestone go, with a reason (FN1's own command). */
const waive = (milestoneId: string) =>
  executeCommand(exec, { entityIds: [E] }, waiveMilestone, {
    entityId: E,
    milestoneId,
    reason: 'Agreed with the customer',
  });

/** The person's part of an order in a month, as the close made it. */
async function partOf(month: string, o: OrderMade): Promise<string> {
  const part = (await accrualsOf(person.id, month)).find((r) => r.order === o.id);
  if (part === undefined) throw new Error('no part for the order');
  return part.id;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether a promise has settled, without waiting for it. */
function watch(p: Promise<unknown>): { settled: boolean } {
  const state = { settled: false };
  p.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  return state;
}

describe("paid is TC3's rule: a receipt's link left the order owing nothing", () => {
  const MONTH = '1996-09';
  let waivedAfter: OrderMade;
  let waivedBefore: OrderMade;
  let allWaived: OrderMade;
  let paidAtClose: OrderMade;
  let creditFirst: OrderMade;
  let outOfOrder: OrderMade;
  let commissionWaivedAfter: string;
  let commissionAllWaived: string;
  let commissionCreditFirst: string;
  let closed: { released: number };

  beforeAll(async () => {
    await rule(MONTH, { mode: 'flat', slabs: [['0', '10.00']] });
    await target(person.id, MONTH, 'orders', '9');
    waivedAfter = await order(person.id, '1996-09-02');
    waivedBefore = await order(person.id, '1996-09-03');
    allWaived = await order(person.id, '1996-09-04');
    paidAtClose = await order(person.id, '1996-09-05');
    creditFirst = await order(person.id, '1996-09-06');
    outOfOrder = await order(person.id, '1996-09-07');
    commissionWaivedAfter = await commission(waivedAfter);
    commissionAllWaived = await commission(allWaived);
    commissionCreditFirst = await commission(creditFirst);
    // Before the close: a receipt pays the advance and the balance is waived after it; the balance
    // is waived first and a receipt then pays the advance; every milestone waived, nothing paid;
    // two receipts pay the order in full.
    await link(await voucher('receipt', '6000.00'), waivedAfter);
    await waive(waivedAfter.balance);
    await waive(waivedBefore.balance);
    await link(await voucher('receipt', '6000.00'), waivedBefore);
    await waive(allWaived.advance);
    await waive(allWaived.balance);
    await link(await voucher('receipt', '6000.00'), paidAtClose);
    await link(await voucher('receipt', '4000.00'), paidAtClose);
    closed = await close(MONTH);
  });

  it('agrees with finance.order.paid: a waiver after the last receipt never pays an order', async () => {
    expect(await events(waivedAfter, 'finance.order.paid')).toEqual([]);
    expect(await events(waivedBefore, 'finance.order.paid')).toHaveLength(1);
    expect(await events(allWaived, 'finance.order.paid')).toEqual([]);
    // The orders paid by a receipt's link are released at the close, with no event of their own;
    // the others wait. (People earlier runs of this file made still hold the role, with their own
    // orders of the month.)
    expect(closed.released).toBeGreaterThanOrEqual(2);
    expect((await ledger(await partOf(MONTH, paidAtClose))).map((r) => [r.kind, r.event])).toEqual([
      ['accrue', null],
      ['release', null],
    ]);
    expect(await stateOf(await partOf(MONTH, waivedBefore))).toBe('released');
    expect(await stateOf(await partOf(MONTH, waivedAfter))).toBe('accrued');
    expect(await stateOf(await partOf(MONTH, allWaived))).toBe('accrued');
    expect(await deliver(releaseOrderIncentives, waivedAfter, newId())).toEqual({ moved: 0 });
    expect(await deliver(releaseOrderIncentives, allWaived, newId())).toEqual({ moved: 0 });
  });

  it('a waiver is no credit note: the statement says nothing of one, and HR cancels nothing', async () => {
    await copy(commissionWaivedAfter);
    await copy(commissionAllWaived);
    for (const c of [commissionWaivedAfter, commissionAllWaived]) {
      const copied = await partnerCopy(c);
      expect(await stateOf(copied)).toBe('accrued');
      expect(
        await failure(hr, cancelIncentive, { entityId: E, accrualId: copied, reason: 'Waived' }),
      ).toEqual({ code: 'conflict', reason: 'incentive_cancel_not_settled' });
    }
    const statement = await executeQuery(
      hr,
      { entityIds: [E] },
      (ctx) =>
        readIncentiveStatement(ctx, {
          entityId: E,
          month: MONTH,
          payeeKind: 'person',
          payeeId: person.id,
        }),
      { name: 'incentiveStatementTest' },
    );
    const byOrder = new Map(statement.lines.map((l) => [l.orderId, l]));
    for (const o of [waivedAfter, allWaived]) {
      expect(byOrder.get(o.id)).toMatchObject({ state: 'accrued', settledByCreditNote: false });
    }
  });

  it('a credit note first and a receipt paying the rest releases, staff and partner', async () => {
    await copy(commissionCreditFirst);
    await link(await voucher('credit_note', '1000.00'), creditFirst);
    expect(await events(creditFirst, 'finance.order.paid')).toEqual([]);
    await link(await voucher('receipt', '9000.00'), creditFirst);
    const [event] = await events(creditFirst, 'finance.order.paid');
    if (event === undefined) throw new Error('no finance.order.paid');
    expect(await deliver(releaseOrderIncentives, creditFirst, event)).toEqual({ moved: 2 });
    expect(await stateOf(await partOf(MONTH, creditFirst))).toBe('released');
    expect(await stateOf(await partnerCopy(commissionCreditFirst))).toBe('released');
  });

  it('events out of order, or delivered again after a withdrawal, end where the order is', async () => {
    const part = await partOf(MONTH, outOfOrder);
    await link(await voucher('receipt', '6000.00'), outOfOrder);
    const rest = await voucher('receipt', '4000.00');
    await link(rest, outOfOrder);
    const [paid1] = await events(outOfOrder, 'finance.order.paid');
    if (paid1 === undefined) throw new Error('no finance.order.paid');
    // An unpaid event arriving before the paid one withdraws nothing: the order is paid.
    expect(await deliver(withdrawOrderIncentives, outOfOrder, newId())).toEqual({ moved: 0 });
    expect(await deliver(releaseOrderIncentives, outOfOrder, paid1)).toEqual({ moved: 1 });
    await unlink(rest);
    const [unpaid] = await events(outOfOrder, 'finance.order.unpaid');
    if (unpaid === undefined) throw new Error('no finance.order.unpaid');
    // The paid event again before the unpaid one: it moved the part already.
    expect(await deliver(releaseOrderIncentives, outOfOrder, paid1)).toEqual({ moved: 0 });
    expect(await deliver(withdrawOrderIncentives, outOfOrder, unpaid)).toEqual({ moved: 1 });
    await link(await voucher('receipt', '4000.00'), outOfOrder);
    const paid2 = (await events(outOfOrder, 'finance.order.paid')).at(-1) ?? '';
    expect(paid2).not.toBe(paid1);
    // The first paid event delivered again once the order is paid anew moves nothing, and fails
    // nothing; the new one releases the part.
    expect(await deliver(releaseOrderIncentives, outOfOrder, paid1)).toEqual({ moved: 0 });
    expect(await deliver(releaseOrderIncentives, outOfOrder, paid2)).toEqual({ moved: 1 });
    expect((await ledger(part)).map((r) => [r.kind, r.event])).toEqual([
      ['accrue', null],
      ['release', paid1],
      ['withdraw', unpaid],
      ['release', paid2],
    ]);
  });
});

describe("HR3 and TC3 take an order's lock in turn", () => {
  const MONTH = '1996-10';
  let paidMeanwhile: OrderMade;
  let linkedAfter: OrderMade;

  beforeAll(async () => {
    await rule(MONTH, { mode: 'flat', slabs: [['0', '10.00']] });
    await target(person.id, MONTH, 'orders', '9');
    paidMeanwhile = await order(person.id, '1996-10-02');
    linkedAfter = await order(person.id, '1996-10-03');
  });

  it('a close waits for a receipt being linked, then releases the part it paid', async () => {
    const receipt = await voucher('receipt', '10000.00');
    let pending: { settled: boolean } = { settled: false };
    let closing: ReturnType<typeof close> | undefined;
    // Accounts link the receipt through TC3's own definer (app.recon_link(), which locks the order
    // for update); the close starts while that link is not committed yet.
    await asPrincipal(accounts, async ({ tx }) => {
      await tx.execute(
        sql`select app.recon_link(${JSON.stringify({
          id: newId(),
          voucherId: receipt,
          orderId: paidMeanwhile.id,
          refType: 'sales_order',
          refId: paidMeanwhile.id,
          method: 'manual',
          applied: '10000.00',
          payments: [
            { id: newId(), milestoneId: paidMeanwhile.advance, amount: '6000.00' },
            { id: newId(), milestoneId: paidMeanwhile.balance, amount: '4000.00' },
          ],
          milestones: [
            { id: paidMeanwhile.advance, state: 'paid' },
            { id: paidMeanwhile.balance, state: 'paid' },
          ],
        })}::jsonb)`,
      );
      closing = close(MONTH);
      pending = watch(closing);
      await pause(800);
      expect(pending.settled).toBe(false);
    });
    expect(await closing).toMatchObject({ closed: true });
    expect(
      (await ledger(await partOf(MONTH, paidMeanwhile))).map((r) => [r.kind, r.event]),
    ).toEqual([
      ['accrue', null],
      ['release', null],
    ]);
    expect(await stateOf(await partOf(MONTH, linkedAfter))).toBe('accrued');
  });

  it('a link waits for a worker that read the order unpaid, and its event then finds the part', async () => {
    await link(await voucher('receipt', '6000.00'), linkedAfter);
    const rest = await voucher('receipt', '4000.00');
    let linking: Promise<void> | undefined;
    await asPrincipal(workers(), async ({ tx }) => {
      await tx.execute(
        sql`select app.incentive_order_facts(${E}::smallint, ${linkedAfter.id}::uuid)`,
      );
      linking = link(rest, linkedAfter);
      const pending = watch(linking);
      await pause(800);
      expect(pending.settled).toBe(false);
    });
    await linking;
    const [event] = await events(linkedAfter, 'finance.order.paid');
    if (event === undefined) throw new Error('no finance.order.paid');
    expect(await deliver(releaseOrderIncentives, linkedAfter, event)).toEqual({ moved: 1 });
  });
});

describe("a company's match and its close at the same moment (00:30 IST)", () => {
  /** Two orders of the month and one outside it, made in the order of their ids. */
  async function orders(month: string) {
    await rule(month, { mode: 'flat', slabs: [['0', '10.00']] });
    await target(person.id, month, 'orders', '9');
    const first = await order(person.id, `${month}-02`);
    const second = await order(person.id, `${month}-03`);
    const outside = await order(exec.id, '1995-01-10');
    return { first, second, outside };
  }

  /** Receipts paying each order in full, waiting for the matcher in the order given. */
  async function received(...paid: OrderMade[]): Promise<void> {
    for (const [i, o] of paid.entries()) {
      const id = await voucher('receipt', '10000.00');
      await asMigrator(
        (m) => m`update tally_vouchers set state = 'received', buyer_order_no = ${o.soNo},
                   received_at = ${`1995-01-01T00:00:0${String(i)}Z`} where id = ${id}`,
      );
    }
  }

  /** Holds an order's row as another writer would, until released. */
  async function hold(o: OrderMade): Promise<{ release: () => Promise<void> }> {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    let isHeld: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (isHeld = resolve));
    const done = asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select 1 from sales_orders where id = ${o.id} for update`;
        isHeld();
        await released;
      }),
    );
    await Promise.race([held, done]);
    return {
      release: async () => {
        release();
        await done;
      },
    };
  }

  /** Waits until a request's statement naming `definer` waits on a lock: at most 5 s. */
  async function waiting(definer: string): Promise<void> {
    const deadline = Date.now() + 5_000;
    for (;;) {
      const [row] = await asMigrator(
        (m) => m<{ n: number }[]>`
          select count(*)::int as n from pg_stat_activity
           where usename = 'app_user' and wait_event_type = 'Lock'
             and query like ${`%${definer}%`}`,
      );
      if ((row?.n ?? 0) > 0) return;
      if (Date.now() > deadline) throw new Error(`${definer} waited on no lock in 5 s`);
      await pause(50);
    }
  }

  /** What a call answered, or the database error it was refused with. */
  const outcome = (r: PromiseSettledResult<unknown>): unknown =>
    r.status === 'fulfilled'
      ? r.value
      : ((r.reason as { details?: { sqlstate?: string } }).details?.sqlstate ?? r.reason);

  const match = () =>
    executeCommand(workers(), { entityIds: [E] }, reconcileVouchers, { entityId: E });

  it('a match part way through its orders, then the close: neither is refused', async () => {
    const MONTH = '1997-01';
    const { first, second, outside } = await orders(MONTH);
    // The match takes the second order, then waits on the one held, with the first still to take;
    // the close takes the month's orders by id. In turn on the orders alone, each would end up
    // waiting for the other (40P01).
    await received(second, outside, first);
    const held = await hold(outside);
    const matching = match();
    const closing = waiting('app.recon_order').then(() => close(MONTH));
    try {
      await waiting('app.incentive_orders_paid');
    } finally {
      await held.release();
    }
    const [matched, closed] = await Promise.allSettled([matching, closing]);
    expect({ match: outcome(matched), close: outcome(closed) }).toMatchObject({
      match: { linked: expect.any(Number) as number },
      close: { closed: true },
    });
    // The close read the orders after the match had paid them, so it released both parts.
    for (const o of [first, second]) {
      expect(await stateOf(await partOf(MONTH, o))).toBe('released');
    }
  });

  it('a close part way through its orders, then the match: neither is refused', async () => {
    const MONTH = '1997-02';
    const { first, second } = await orders(MONTH);
    await received(second, first);
    const held = await hold(second);
    const closing = close(MONTH);
    const matching = waiting('app.incentive_orders_paid').then(match);
    try {
      await waiting('app.recon_waiting');
    } finally {
      await held.release();
    }
    const [matched, closed] = await Promise.allSettled([matching, closing]);
    expect({ match: outcome(matched), close: outcome(closed) }).toMatchObject({
      match: { linked: expect.any(Number) as number },
      close: { closed: true },
    });
    // The close read them unpaid; the match paid them after it, and its events release the parts.
    for (const o of [first, second]) {
      expect(await stateOf(await partOf(MONTH, o))).toBe('accrued');
      const [event] = await events(o, 'finance.order.paid');
      if (event === undefined) throw new Error('no finance.order.paid');
      expect(await deliver(releaseOrderIncentives, o, event)).toEqual({ moved: 1 });
    }
  });
});

describe("the close's inputs", () => {
  it('reads each target as it stood when the month ended', async () => {
    const MONTH = '1996-11';
    await rule(MONTH, { mode: 'flat', slabs: [['100', '20.00']] });
    await target(person.id, MONTH, 'orders', '2');
    await order(person.id, '1996-11-04');
    // A lower target for the month set after it ended changes nothing.
    await target(person.id, MONTH, 'orders', '1', new Date().toISOString());
    await close(MONTH);
    const [row] = await asMigrator(
      (m) => m<{ outcome: string; target: string; amount: string }[]>`
        select outcome, target::text as target, amount::text as amount from incentive_accruals
         where entity_id = ${E} and user_id = ${person.id} and month = ${`${MONTH}-01`} and kind = 'accrue'`,
    );
    expect(row).toEqual({ outcome: 'below_slab', target: '2.00', amount: '0.00' });
  });

  it("closes months from a referral partner's first commission, with no staff rule before it", async () => {
    const o = await order(exec.id, '1995-06-08');
    const c = await commission(o, { at: '1995-06-10T06:00:00Z' });
    await copy(c);
    const due = await executeQuery(
      workers(),
      { entityIds: [E] },
      (ctx) => incentiveMonthsDue(ctx, E, 1),
      { name: 'incentiveMonthsDueTest' },
    );
    expect(due).toEqual(['1995-06']);
    expect(await close('1995-06')).toMatchObject({ closed: true });
    const months = await executeQuery(
      hr,
      { entityIds: [E] },
      (ctx) => listIncentiveMonths(ctx, { entityId: E }),
      { name: 'incentiveStatementTest' },
    );
    expect(months.months.map((m) => m.month)).toContain('1995-06');
    const payeeId = await partnerOf(c);
    const statement = await executeQuery(
      hr,
      { entityIds: [E] },
      (ctx) =>
        readIncentiveStatement(ctx, {
          entityId: E,
          month: '1995-06',
          payeeKind: 'partner',
          payeeId,
        }),
      { name: 'incentiveStatementTest' },
    );
    expect(statement.lines).toHaveLength(1);
  });
});

describe('a payee is named only when it is a payee of the company', () => {
  const MONTH = '1996-12';
  let o: OrderMade;
  let partner: string;
  const number = `+9198${String(Date.now()).slice(-8)}`;

  beforeAll(async () => {
    o = await order(person.id, '1996-12-02');
    const c = await commission(o, { at: '1996-12-03T06:00:00Z', phone: number });
    await copy(c);
    partner = await partnerOf(c);
  });

  const payees = (who: Principal, entityId: number, users: string[], partners: string[]) =>
    asPrincipal(who, async ({ tx }) => [
      ...(await tx.execute(sql`select kind, id, name, phone, phone_last4
                       from app.incentive_payees(${entityId}::smallint, ${`{${users.join(',')}}`}::uuid[],
                                                 ${`{${partners.join(',')}}`}::uuid[])`)),
    ]);

  it('answers no customer, partner or person outside the ledger of the company asked', async () => {
    const customer = await lead(1);
    // A customer that is no payee, a person with no accrual in the company, and a partner of
    // company 3 asked for company 1: nothing.
    expect(await payees(hr, E, [exec.id], [customer.accountId])).toEqual([]);
    expect(await payees(hr, 1, [person.id], [partner])).toEqual([]);
    const statement = await executeQuery(
      hr,
      { entityIds: [E] },
      (ctx) =>
        readIncentiveStatement(ctx, {
          entityId: E,
          month: MONTH,
          payeeKind: 'partner',
          payeeId: customer.accountId,
        }),
      { name: 'incentiveStatementTest' },
    );
    expect(statement).toMatchObject({
      lines: [],
      payee: { name: null, phone: null, phoneLast4: null },
    });
  });

  it("gives a partner's whole number only to a reader of the customer, the last four digits to HR", async () => {
    expect(await payees(hr, E, [], [partner])).toEqual([
      {
        kind: 'partner',
        id: partner,
        name: 'Incentive test partner',
        phone: null,
        phone_last4: number.slice(-4),
      },
    ]);
    expect(await payees(exec, E, [], [partner])).toEqual([
      {
        kind: 'partner',
        id: partner,
        name: 'Incentive test partner',
        phone: number,
        phone_last4: number.slice(-4),
      },
    ]);
  });
});

/** The platform's commands, each with a valid input, by name. */
function platformCommands(): (readonly [string, AnyCommand, unknown])[] {
  const order0 = { entityId: E, orderId: newId(), eventId: newId() };
  return [
    ['hr.incentive.close', closeIncentiveMonth, { entityId: E, month: '1996-08' }],
    ['hr.incentive.release', releaseOrderIncentives, order0],
    ['hr.incentive.withdraw', withdrawOrderIncentives, order0],
    ['hr.incentive.cancel_order', cancelOrderIncentives, order0],
    [
      'hr.incentive.copy_partner',
      copyPartnerIncentive,
      { entityId: E, commissionAccrualId: newId(), eventId: newId() },
    ],
  ];
}

describe("the platform's commands are the platform's alone", () => {
  it.each(platformCommands())(
    '%s: refused to a person, the Executive and HR included',
    async (_name, command, input) => {
      for (const who of [exec, hr]) {
        expect(await failure(who, command, input)).toMatchObject({ code: 'forbidden' });
      }
    },
  );

  it.each(platformCommands())(
    '%s: refused for a company outside the request',
    async (_name, command, input) => {
      expect(await failure(workers([1]), command, input, [1])).toMatchObject({
        code: 'forbidden',
      });
    },
  );

  it('and no definer of the ledger answers a person', async () => {
    for (const statement of [
      sql`select app.incentive_close_facts(${E}::smallint, '1996-08-01'::date)`,
      sql`select app.incentive_close_record(${JSON.stringify({ id: newId(), entityId: E, month: '1996-08-01' })}::jsonb)`,
      sql`select app.incentive_move(${JSON.stringify({ entityId: E, rows: [] })}::jsonb)`,
      sql`select * from app.incentive_actuals(${E}::smallint, now(), now(), '{}'::uuid[])`,
    ]) {
      await expect(asPrincipal(hr, ({ tx }) => tx.execute(statement))).rejects.toThrow();
    }
  });
});

describe('incentive rules', () => {
  const thisMonth = (): string => istCalendarDate(new Date()).slice(0, 7);
  const input = (
    roleKey: StaffRoleKey,
    month = thisMonth(),
    expectedVersion: number | null = null,
  ) => ({
    entityId: E,
    roleKey,
    expectedVersion,
    metric: 'kw' as const,
    mode: 'stepped' as const,
    releaseOn: 'order_paid' as const,
    effectiveFrom: month,
    slabs: [
      { fromPct: '80', perUnit: '500.00' },
      { fromPct: '100', perUnit: '1000.00' },
    ],
  });

  /** The newest version of a role's kW rule, as the page that publishes the next one reads it. */
  async function newest(roleKey: StaffRoleKey): Promise<number | null> {
    const { rules } = await asPrincipal(hr, (ctx) => listIncentiveRules(ctx, { entityId: E }));
    return rules.find((r) => r.roleKey === roleKey && r.metric === 'kw')?.version ?? null;
  }

  it('refuses a rule over one its page never read, and keeps the other (review finding 9)', async () => {
    const role = 'inventory_manager';
    const read = await newest(role);
    const publish = (from: number | null, perUnit: string) => ({
      ...input(role, thisMonth(), from),
      slabs: [{ fromPct: '80', perUnit }],
    });
    const first = await executeCommand(
      hr,
      { entityIds: [E] },
      publishIncentiveRule,
      publish(read, '500.00'),
    );
    const meanwhile = { code: 'conflict', reason: 'incentive_rule_changed_meanwhile' };
    for (const old of [read, first.version + 1]) {
      expect(await failure(hr, publishIncentiveRule, publish(old, '600.00'))).toEqual(meanwhile);
    }
    expect(await newest(role)).toBe(first.version);
  });

  /** The kW rule of a role with one level from 80 % that pays so much, from a month. */
  const paying = (roleKey: StaffRoleKey, month: string, perUnit: string, over: number | null) => ({
    ...input(roleKey, month, over),
    slabs: [{ fromPct: '80', perUnit }],
  });
  const rule = (given: unknown) =>
    executeCommand(hr, { entityIds: [E] }, publishIncentiveRule, given);
  const stopFrom = (roleKey: StaffRoleKey, effectiveFrom: string, expectedVersion: number) =>
    executeCommand(hr, { entityIds: [E] }, archiveIncentiveRule, {
      entityId: E,
      roleKey,
      metric: 'kw',
      effectiveFrom,
      expectedVersion,
    });
  /** Why one of two at the same moment was refused; undefined for the one that went through. */
  const told = (command: AnyCommand, given: unknown): Promise<unknown> =>
    executeCommand(hr, { entityIds: [E] }, command, given).then(
      () => undefined,
      (e: unknown) => (e as { details?: { reason?: unknown } }).details?.reason ?? e,
    );
  /** What the month's close goes by: the rate of the role's kW rule in a month, null for none. */
  async function closePays(roleKey: StaffRoleKey, month: string): Promise<string | null> {
    const [row] = (await asPrincipal(workers(), ({ tx }) =>
      tx.execute(
        sql`select app.incentive_close_facts(${E}::smallint, ${`${month}-01`}::date) -> 'rules' as rules`,
      ),
    )) as unknown as {
      rules: { roleKey: string; metric: string; slabs: { perUnit: string }[] }[];
    }[];
    const found = row?.rules.find((r) => r.roleKey === roleKey && r.metric === 'kw');
    return found === undefined ? null : Number(found.slabs[0]?.perUnit).toFixed(2);
  }

  it('refuses a stop over a rule its page never read (review finding N4)', async () => {
    const role = 'project_manager';
    const first = await rule(paying(role, thisMonth(), '300.00', await newest(role)));
    const second = await rule(paying(role, thisMonth(), '450.00', first.version));
    const stop = { entityId: E, roleKey: role, metric: 'kw', effectiveFrom: thisMonth() };
    expect(
      await failure(hr, archiveIncentiveRule, { ...stop, expectedVersion: first.version }),
    ).toEqual({ code: 'conflict', reason: 'incentive_rule_changed_meanwhile' });
    expect(await newest(role)).toBe(second.version);
    expect(await failure(hr, archiveIncentiveRule, stop)).toMatchObject({
      code: 'validation_failed',
    });
    expect(await stopFrom(role, thisMonth(), second.version)).toMatchObject({ archived: true });
  });

  it('of two who change one rule in the same moment, one is told in its own words (findings N2 and N4)', async () => {
    const role = 'general_manager';
    let read = (await rule(paying(role, '2099-01', '300.00', await newest(role)))).version;
    const stop = { entityId: E, roleKey: role, metric: 'kw', effectiveFrom: '2099-01' };
    for (let round = 0; round < 6; round++) {
      const answers = await Promise.all([
        told(publishIncentiveRule, paying(role, '2099-01', '400.00', read)),
        told(archiveIncentiveRule, { ...stop, expectedVersion: read }),
      ]);
      const [published, stopped] = answers;
      // Whoever was first, there is one version more, and the other is told what happened.
      if (published === undefined) expect(stopped).toBe('incentive_rule_changed_meanwhile');
      else expect([published, stopped]).toEqual(['incentive_rule_changed_meanwhile', undefined]);
      expect(await newest(role)).toBe(read + 1);
      read += 1;
      if (stopped === undefined)
        read = (await rule(paying(role, '2099-01', '300.00', read))).version;
    }
  });

  it('takes a stop back with the rule that was to come, each in its month (review finding N1)', async () => {
    const role = 'field_engineer';
    const months = ['2099-01', '2099-02', '2099-03', '2099-04'];
    const pays = () => Promise.all(months.map((month) => closePays(role, month)));
    const resume = (expectedVersion: number) => ({
      entityId: E,
      roleKey: role,
      metric: 'kw',
      expectedVersion,
    });
    const now = await rule(paying(role, '2098-01', '300.00', await newest(role)));
    const coming = await rule(paying(role, '2099-03', '450.00', now.version));
    const before = await pays();
    expect(before).toEqual(['300.00', '300.00', '450.00', '450.00']);

    // Stopped from before the rule to come: the rule in force goes on, and the other still comes.
    const early = await stopFrom(role, '2099-02', coming.version);
    expect(await pays()).toEqual(['300.00', null, null, null]);
    expect(await failure(hr, resumeIncentiveRule, resume(coming.version))).toEqual({
      code: 'conflict',
      reason: 'incentive_rule_changed_meanwhile',
    });
    const back = await executeCommand(
      hr,
      { entityIds: [E] },
      resumeIncentiveRule,
      resume(early.version),
    );
    expect(
      back.rules.map((r) => [r.version - early.version, r.effectiveFrom, r.slabs[0]?.perUnit]),
    ).toEqual([
      [1, '2099-02', '300.00'],
      [2, '2099-03', '450.00'],
    ]);
    expect(back.rules[0]).toMatchObject({ mode: 'stepped', releaseOn: 'order_paid' });
    expect(await pays()).toEqual(before);
    // One row of the audit for each version put back.
    const [audited] = await asMigrator(
      (m) => m<{ rows: number }[]>`
        select count(*)::int as rows from audit_logs
         where aggregate_id = any (${back.rules.map((r) => r.id)}::text[])
           and command = 'hr.incentive.rule.resume'`,
    );
    expect(audited?.rows).toBe(2);

    // Stopped from its own month: the rule to come comes, not the one it takes the place of.
    const late = await stopFrom(role, '2099-03', early.version + 2);
    expect(await pays()).toEqual(['300.00', '300.00', null, null]);
    // Two who take it back at once put it back once.
    const answers = await Promise.all([
      told(resumeIncentiveRule, resume(late.version)),
      told(resumeIncentiveRule, resume(late.version)),
    ]);
    expect(answers.sort()).toEqual(['incentive_rule_changed_meanwhile', undefined]);
    expect(await newest(role)).toBe(late.version + 1);
    expect(await pays()).toEqual(before);
    // There is no stop left to take back.
    expect(await failure(hr, resumeIncentiveRule, resume(late.version + 1))).toMatchObject({
      code: 'conflict',
    });
  });

  it('HR publishes a version from this month, then archives it', async () => {
    const published = await executeCommand(hr, { entityIds: [E] }, publishIncentiveRule, {
      ...input('store_manager', thisMonth(), await newest('store_manager')),
    });
    expect(published).toMatchObject({ archived: false, mode: 'stepped', releaseOn: 'order_paid' });
    const archived = await executeCommand(hr, { entityIds: [E] }, archiveIncentiveRule, {
      entityId: E,
      roleKey: 'store_manager',
      metric: 'kw',
      effectiveFrom: thisMonth(),
      expectedVersion: published.version,
    });
    expect(archived).toMatchObject({ archived: true, version: published.version + 1, slabs: [] });
    expect(
      await failure(hr, archiveIncentiveRule, {
        entityId: E,
        roleKey: 'store_manager',
        metric: 'kw',
        effectiveFrom: thisMonth(),
        expectedVersion: archived.version,
      }),
    ).toEqual({ code: 'conflict', reason: 'incentive_rule_missing' });
    // The audit row names the role, metric, version and slabs counted, never a rate.
    const [row] = await asMigrator(
      (m) => m<{ after_json: Record<string, unknown> }[]>`
        select after_json from audit_logs where aggregate_id = ${published.id}`,
    );
    expect(row?.after_json).toEqual({
      bosRole: 'store_manager',
      targetMetric: 'kw',
      version: published.version,
      startsOn: `${thisMonth()}-01`,
      slabCount: 2,
    });
  });

  it('refuses a month already begun, payment release for calls, and repeated slabs', async () => {
    expect(await failure(hr, publishIncentiveRule, input('field_engineer', '2020-01'))).toEqual({
      code: 'validation_failed',
      reason: 'incentive_rule_month_past',
    });
    expect(
      await failure(hr, publishIncentiveRule, { ...input('field_engineer'), metric: 'calls' }),
    ).toMatchObject({ code: 'validation_failed' });
    expect(
      await failure(hr, publishIncentiveRule, {
        ...input('field_engineer'),
        slabs: [
          { fromPct: '80', perUnit: '1.00' },
          { fromPct: '80.00', perUnit: '2.00' },
        ],
      }),
    ).toMatchObject({ code: 'validation_failed' });
  });

  it('is denied without hr.incentive.manage, for another company, and to an agent', async () => {
    expect(await failure(accounts, publishIncentiveRule, input('accounts'))).toMatchObject({
      code: 'forbidden',
    });
    expect(await failure(hrOther, publishIncentiveRule, input('accounts'), [1])).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(principalFor('agent:chief', [E]), publishIncentiveRule, input('accounts')),
    ).toMatchObject({ code: 'forbidden' });
    const read = { entityId: E, roleKey: 'accounts', metric: 'kw', expectedVersion: 1 };
    const refused = { code: 'forbidden' };
    for (const [command, given] of [
      [archiveIncentiveRule, { ...read, effectiveFrom: thisMonth() }],
      [resumeIncentiveRule, read],
    ] as const) {
      expect(await failure(accounts, command, given)).toMatchObject(refused);
      expect(await failure(hrOther, command, given, [1])).toMatchObject(refused);
      expect(await failure(principalFor('agent:chief', [E]), command, given)).toMatchObject(
        refused,
      );
    }
  });
});
