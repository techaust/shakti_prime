// HR3 the incentive engine (docs/03-roadmap-appendix/phase5.md §8.3): incentive_rules, their
// slabs, incentive_closes and the ledger incentive_accruals on real row security, on both pools. A
// person reads their own ledger rows; HR and the Executive the company's; every other role, every
// agent, the platform and the reporting role nothing. No request role writes any of the tables,
// the ledger is append-only even to its owner and moves only as the incentive-accrual machine
// says, hr.incentives.process is held by no role, and a person reaches none of the platform's
// definers. Company 3 holds this file's rows; every amount is a synthetic test value.
import {
  hasGrant,
  newId,
  type Principal,
  ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  withoutContext,
} from '../../src/testing/index';

const E = 3;
/** A month far ahead no other run of this file is likely to have taken: its close is this run's. */
const YEAR = String(2100 + Math.floor(Math.random() * 800));
const MON = 1 + Math.floor(Math.random() * 11);
const MONTH = `${YEAR}-${String(MON).padStart(2, '0')}-01`;
/** The month after, where the person's nil accrual is (a person's month under a rule is one). */
const NEXT = `${YEAR}-${String(MON + 1).padStart(2, '0')}-01`;

/** The database's message for a refused statement (drizzle wraps it as the cause). */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

let person: { id: string };
let other: { id: string };
let ruleId: string;
let mine: string;
let theirs: string;
let nil: string;
let closeId: string;

const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** The person as the request carries them: their role's grants, in company 3. */
const asPerson = (id: string): Principal => ({ ...principalFor('tele_caller_lc', [E]), id });

/** Which of this file's ledger rows `who` reads, on the request pool or the read-only one. */
async function readsOf(who: Principal, reader: boolean): Promise<string[]> {
  const rows = (await withRequestContext(
    who,
    {},
    ({ tx }) =>
      tx.execute(sql`select id from incentive_accruals where id in (${mine}, ${theirs}, ${nil})
                     order by id`),
    { reader },
  )) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

const accrue = (id: string, userId: string, outcome: string, amount: string): SQL => sql`
  insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id, month,
                                  metric, measure, amount, created_by)
  values (${id}, ${E}, 0, 'accrue', 'accrued', ${outcome}, ${userId}, ${ruleId}, ${MONTH}, 'calls',
          ${outcome === 'earned' ? 10 : null}, ${amount}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;

/** A movement of an accrual as the definers write it, written straight as the table owner. */
async function move(
  accrualId: string,
  kind: string,
  state: string,
  seq: number,
  extra: { amount?: string; userId?: string } = {},
): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id, rule_id,
                                            amount, created_by)
      values (${newId()}, ${E}, ${accrualId}, ${seq}, ${kind}, ${state}, ${extra.userId ?? person.id},
              ${ruleId}, ${extra.amount ?? '250.00'}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
  );
}

beforeAll(async () => {
  person = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }]);
  other = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }]);
  ruleId = newId();
  [mine, theirs, nil, closeId] = [newId(), newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                 release_on, published_by)
        select ${ruleId}, ${E}, 'tele_caller_lc', 'calls', coalesce(max(version), 0) + 1, ${MONTH}, 'flat',
               'month_confirmed', ${SYSTEM_WORKERS_PRINCIPAL_ID}
          from incentive_rules where entity_id = ${E} and role_key = 'tele_caller_lc' and metric = 'calls'`;
      await tx`insert into incentive_rule_slabs (id, entity_id, rule_id, from_pct, per_unit)
        values (${newId()}, ${E}, ${ruleId}, 0, 25.00)`;
      await tx`insert into incentive_closes (id, entity_id, month, closed_by)
        values (${closeId}, ${E}, ${MONTH}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
      for (const [id, userId, outcome, amount, month] of [
        [mine, person.id, 'earned', '250.00', MONTH],
        [theirs, other.id, 'earned', '250.00', MONTH],
        [nil, person.id, 'no_target', '0.00', NEXT],
      ] as const) {
        await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                   month, metric, measure, amount, created_by)
          values (${id}, ${E}, 0, 'accrue', 'accrued', ${outcome}, ${userId}, ${ruleId}, ${month}, 'calls',
                  ${outcome === 'earned' ? 10 : null}, ${amount}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
      }
    }),
  );
});

afterAll(closeDb);

describe('who reads the incentive ledger, on both pools', () => {
  it('a person reads their own rows only, a nil accrual included', async () => {
    for (const reader of [false, true]) {
      expect(await readsOf(asPerson(person.id), reader)).toEqual([mine, nil].sort());
      expect(await readsOf(asPerson(other.id), reader)).toEqual([theirs]);
    }
  });

  it.each(ROLE_KEYS)(
    '%s reads every row exactly with hr.incentive.read or .manage for every company',
    async (role) => {
      const principal = principalFor(role, [E]);
      const all =
        hasGrant(principal.permissions, 'hr.incentive.read', 'all') ||
        hasGrant(principal.permissions, 'hr.incentive.manage', 'all');
      for (const reader of [false, true]) {
        expect(await readsOf(principal, reader)).toEqual(all ? [mine, theirs, nil].sort() : []);
      }
    },
  );

  it('HR and the Executive read none of another company', async () => {
    for (const role of ['hr_admin', 'executive'] as const) {
      expect(await readsOf(principalFor(role, [1]), false)).toEqual([]);
    }
  });

  it('the rules are read only with hr.incentive.manage, the closed months by any statement reader', async () => {
    const read = (who: Principal) =>
      asPrincipal(who, async ({ tx }) => ({
        rules: (
          (await tx.execute(sql`select id from incentive_rules where id = ${ruleId}`)) as unknown[]
        ).length,
        closes: (
          (await tx.execute(
            sql`select id from incentive_closes where id = ${closeId}`,
          )) as unknown[]
        ).length,
      }));
    expect(await read(principalFor('hr_admin', [E]))).toEqual({ rules: 1, closes: 1 });
    expect(await read(asPerson(person.id))).toEqual({ rules: 0, closes: 1 });
    expect(await read(principalFor('agent:chief', [E]))).toEqual({ rules: 0, closes: 0 });
    expect(await read(workers())).toEqual({ rules: 0, closes: 0 });
  });

  it('nothing without a context, and nothing for the reporting role', async () => {
    expect(await withoutContext(sql`select id from incentive_accruals where id = ${mine}`)).toEqual(
      [],
    );
    const [row] = await asMigrator(
      (m) => m<{ table: string; reporter: boolean }[]>`
        select bool_or(has_table_privilege('readonly_reporter', t, 'SELECT')) as reporter, 'all' as table
          from unnest(array['incentive_rules', 'incentive_rule_slabs', 'incentive_closes',
                            'incentive_accruals']) as t`,
    );
    expect(row?.reporter).toBe(false);
  });
});

describe('who writes the incentive tables', () => {
  it('no request role inserts, updates or deletes any of them, the Executive and the platform included', async () => {
    for (const who of [principalFor('executive', [E]), principalFor('hr_admin', [E]), workers()]) {
      for (const statement of [
        accrue(newId(), person.id, 'earned', '1.00'),
        sql`update incentive_accruals set amount = 1 where id = ${mine}`,
        sql`delete from incentive_accruals where id = ${mine}`,
        sql`update incentive_rules set mode = 'stepped' where id = ${ruleId}`,
        sql`delete from incentive_rule_slabs where rule_id = ${ruleId}`,
        sql`update incentive_closes set confirmed_at = now() where id = ${closeId}`,
      ]) {
        expect(await failure(asPrincipal(who, ({ tx }) => tx.execute(statement)))).toMatch(
          /permission denied/,
        );
      }
    }
  });

  it('the ledger, the rules and their slabs never change, not even for their owner', async () => {
    for (const statement of [
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`update incentive_accruals set amount = 1 where id = ${mine}`,
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`delete from incentive_accruals where id = ${mine}`,
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`update incentive_rules set mode = 'stepped' where id = ${ruleId}`,
      (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
        m`delete from incentive_rule_slabs where rule_id = ${ruleId}`,
    ]) {
      expect(await failure(asMigrator(statement))).toMatch(/append-only/);
    }
  });

  it('a closed month changes only by its confirmation, once', async () => {
    expect(
      await failure(
        asMigrator((m) => m`update incentive_closes set closed_at = now() where id = ${closeId}`),
      ),
    ).toMatch(/only by its confirmation/);
    expect(
      await failure(asMigrator((m) => m`delete from incentive_closes where id = ${closeId}`)),
    ).toMatch(/only by its confirmation/);
  });

  it('a movement follows the incentive-accrual machine, one row after the other', async () => {
    // Withdrawn before it was released, and released twice at the same step: refused.
    expect(await failure(move(mine, 'withdraw', 'withdrawn', 1))).toMatch(/machine allows/);
    await move(mine, 'release', 'released', 1);
    expect(await failure(move(mine, 'release', 'released', 2))).toMatch(/machine allows/);
    expect(await failure(move(mine, 'withdraw', 'withdrawn', 1))).toMatch(/machine allows/);
    // Another amount or payee than its accrual's: refused.
    expect(await failure(move(mine, 'withdraw', 'withdrawn', 2, { amount: '1.00' }))).toMatch(
      /payee, order and amount/,
    );
    expect(await failure(move(mine, 'withdraw', 'withdrawn', 2, { userId: other.id }))).toMatch(
      /payee, order and amount/,
    );
    // A nil accrual never moves; a state that is not the kind's is refused by the table.
    expect(await failure(move(nil, 'release', 'released', 1))).toMatch(/only an earned accrual/);
    expect(await failure(move(mine, 'withdraw', 'released', 2))).toMatch(/kind_state_check/);
  });
});

describe('the platform alone works the ledger', () => {
  it('hr.incentives.process is held by no person or agent role, and none may hold it', async () => {
    const [row] = await asMigrator(
      (m) => m<{ holders: number; staff: boolean; workers: boolean }[]>`
        select (select count(*)::int from role_permissions rp join roles r on r.id = rp.role_id
                 where rp.permission_key = 'hr.incentives.process'
                   and r.key not like 'system:%') as holders,
               app.role_may_hold('hr_admin', 'hr.incentives.process') as staff,
               app.role_may_hold('system:workers', 'hr.incentives.process') as workers`,
    );
    expect(row).toEqual({ holders: 0, staff: false, workers: true });
  });

  it("a person reaches none of the platform's definers, nor the helpers behind them", async () => {
    const hr = await createTestPrincipal('hr_admin', [E]);
    for (const statement of [
      sql`select app.incentive_close_facts(${E}::smallint, ${MONTH}::date)`,
      sql`select app.incentive_close_record(${JSON.stringify({ id: newId(), entityId: E, month: MONTH })}::jsonb)`,
      sql`select app.incentive_move(${JSON.stringify({ entityId: E, rows: [] })}::jsonb)`,
      sql`select app.incentive_order_facts(${E}::smallint, ${newId()}::uuid)`,
      sql`select app.incentive_copy_partner(${JSON.stringify({ id: newId(), entityId: E, commissionAccrualId: newId() })}::jsonb)`,
      sql`select app.incentive_months_due(${E}::smallint, 12)`,
      sql`select app.incentive_orders_paid(${E}::smallint, ${`{${newId()}}`}::uuid[])`,
      sql`select app.incentive_commission_facts(${E}::smallint, ${newId()}::uuid)`,
      sql`select * from app.incentive_actuals(${E}::smallint, now(), now(), '{}'::uuid[])`,
    ]) {
      expect(await failure(asPrincipal(hr, ({ tx }) => tx.execute(statement)))).toMatch(
        /platform alone/,
      );
    }
    for (const statement of [
      sql`select app.incentive_caller(${E}::smallint)`,
      sql`select app.incentive_order_paid(${newId()}::uuid)`,
      sql`select app.incentive_order_settlement(${newId()}::uuid)`,
      sql`select app.incentive_lock_orders(${`{${newId()}}`}::uuid[])`,
      sql`select app.incentive_insert_movement('{}'::jsonb, 'accrued')`,
      sql`select * from app.target_actuals_figures(${E}::smallint, now(), now(), '{}'::uuid[])`,
      sql`select * from app.target_counted_orders(${E}::smallint, now(), now(), '{}'::uuid[])`,
    ]) {
      for (const who of [hr, workers()]) {
        expect(await failure(asPrincipal(who, ({ tx }) => tx.execute(statement)))).toMatch(
          /permission denied/,
        );
      }
    }
  });

  it("the platform reaches none of HR's definers, and an agent none of either", async () => {
    for (const statement of [
      sql`select app.incentive_month_facts(${E}::smallint, ${MONTH}::date)`,
      sql`select app.incentive_rule_publish(${JSON.stringify({ id: newId(), entityId: E })}::jsonb)`,
      sql`select app.incentive_accrual_facts(${E}::smallint, ${mine}::uuid)`,
    ]) {
      expect(await failure(asPrincipal(workers(), ({ tx }) => tx.execute(statement)))).toMatch(
        /HR /,
      );
      expect(
        await failure(
          asPrincipal(principalFor('agent:chief', [E]), ({ tx }) => tx.execute(statement)),
        ),
      ).toMatch(/is required/);
    }
  });

  it('R1 progress stays a person’s: app.target_actuals() refuses the platform', async () => {
    expect(
      await failure(
        asPrincipal(workers(), ({ tx }) =>
          tx.execute(
            sql`select * from app.target_actuals(${E}::smallint, now(), now(), '{}'::uuid[])`,
          ),
        ),
      ),
    ).toMatch(/outside the request/);
  });
});
