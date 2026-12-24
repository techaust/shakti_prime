import {
  ROLE_KEYS,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type EmployeeDto,
  type IncentiveRuleDto,
  type Principal,
  type RoleKey,
  type ShiftDto,
  type ShiftPeopleDto,
  type StaffRoleKey,
  type TargetMetric,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { createEmployee, deactivateEmployee } from '../../src/commands/hr/employees';
import { archiveIncentiveRule, publishIncentiveRule } from '../../src/commands/hr/incentives-rules';
import { setShift } from '../../src/commands/hr/settings';
import { incentiveMonthAt, incentiveRuleStandings } from '../../src/hr/incentive-rule-standing';
import { listIncentiveRules } from '../../src/queries/hr/incentives';
import { countShiftPeople } from '../../src/queries/hr/settings';
import { listStaff } from '../../src/queries/hr/staff';
import { asRead } from '../fixtures/as-read';

// HR's settings pages (docs/03-roadmap-appendix/phase5.md §5 and §8.3): the people counted by
// shift, under each reader's own grants and companies, and the version of an incentive rule in
// force, held equal to what the month's close reads. The shifts, people and rules are this file's
// own, in companies 3 and 4; every hour, month and rate is a test value, never a client's.

const E = 3;
const OTHER = 4;
const TAG = testTag(6);

let hr: Principal;

afterAll(closeDb);

function run<T>(command: AnyCommand, input: unknown): Promise<T> {
  return executeCommand(hr, {}, command, input) as Promise<T>;
}

const count = (who: Principal, entityIds?: number[]): Promise<ShiftPeopleDto> =>
  executeQuery(who, entityIds === undefined ? {} : { entityIds }, countShiftPeople);

/** What a refused read answers with. */
const refusal = (read: Promise<unknown>): Promise<unknown> =>
  read.then(
    () => 'answered',
    (e: unknown) => (e as { code?: unknown }).code,
  );

const shift = (entityId: number | null, name: string) => ({
  entityId,
  name: `${name} ${TAG}`,
  startTime: '08:15',
  endTime: '16:45',
  lunchMinutes: 20,
  graceMinutes: 5,
  weeklyOffDays: [3],
});

const employee = (entityId: number, name: string, shiftId: string | null) =>
  run<EmployeeDto>(createEmployee, {
    entityId,
    name: `${name} ${TAG}`,
    joinedOn: '2031-01-01',
    shiftId,
  });

beforeAll(async () => {
  hr = await createTestPrincipal('hr_admin', [...ALL_ENTITY_IDS]);
});

describe('countShiftPeople', () => {
  let shared: ShiftDto;
  let own: ShiftDto;
  let others: ShiftDto;
  let idle: ShiftDto;
  let archived: ShiftDto;

  /** This file's five shifts as a count names them; undefined where one is not named. */
  const ours = ({ shifts }: ShiftPeopleDto) =>
    Object.fromEntries(
      Object.entries({ shared, own, others, idle, archived }).map(([key, s]) => [
        key,
        shifts.find((c) => c.shiftId === s.id)?.people,
      ]),
    );

  beforeAll(async () => {
    shared = await run<ShiftDto>(setShift, shift(null, 'Shared'));
    own = await run<ShiftDto>(setShift, shift(E, 'Own'));
    others = await run<ShiftDto>(setShift, shift(OTHER, 'Others'));
    idle = await run<ShiftDto>(setShift, shift(E, 'Idle'));
    archived = await run<ShiftDto>(setShift, shift(E, 'Archived'));
    await employee(E, 'Shared one', shared.id);
    await employee(E, 'Shared two', shared.id);
    await employee(OTHER, 'Shared three', shared.id);
    await employee(E, 'Own one', own.id);
    await employee(OTHER, 'Others one', others.id);
    await employee(E, 'Archived one', archived.id);
    await run(setShift, { ...asRead(archived), archived: true });
    const left = await employee(E, 'Own who left', own.id);
    await run(deactivateEmployee, { id: left.id, leftOn: '2031-06-30' });
  });

  it('counts the people of every company of the request on each shift', async () => {
    expect(ours(await count(hr))).toEqual({
      shared: 3,
      own: 1,
      others: 1,
      idle: 0,
      archived: 1,
    });
  });

  it('with one company chosen counts only its people, on a shared shift too', async () => {
    expect(ours(await count(hr, [E]))).toEqual({
      shared: 2,
      own: 1,
      others: undefined,
      idle: 0,
      archived: 1,
    });
    expect(ours(await count(hr, [OTHER]))).toEqual({
      shared: 1,
      own: undefined,
      others: 1,
      idle: undefined,
      archived: undefined,
    });
  });

  it('leaves out who left, whatever shift they had', async () => {
    const person = await employee(E, 'Leaves', own.id);
    expect(ours(await count(hr, [E])).own).toBe(2);
    await run(deactivateEmployee, { id: person.id, leftOn: '2031-02-01' });
    expect(ours(await count(hr, [E])).own).toBe(1);
  });

  it('counts the people with no shift apart, by company, and not those who left', async () => {
    const before = [await count(hr), await count(hr, [E]), await count(hr, [OTHER])];
    const person = await employee(E, 'Without', null);
    const after = [await count(hr), await count(hr, [E]), await count(hr, [OTHER])];
    expect(after.map((c, i) => c.withoutShift - (before[i]?.withoutShift ?? 0))).toEqual([1, 1, 0]);
    expect(after.map((c) => c.shifts)).toEqual(before.map((c) => c.shifts));
    await run(deactivateEmployee, { id: person.id, leftOn: '2031-02-01' });
    expect((await count(hr, [E])).withoutShift).toBe(before[1]?.withoutShift);
  });

  it('says the same number without a shift as the staff list, for each choice of companies', async () => {
    await employee(E, 'No shift for both', null);
    for (const entityIds of [undefined, [E], [OTHER], [E, OTHER]]) {
      const staff = await executeQuery(hr, entityIds === undefined ? {} : { entityIds }, (ctx) =>
        listStaff(ctx, { view: 'missing', lacks: 'shift' }),
      );
      expect(staff.counts.missing?.shift).toBeGreaterThanOrEqual(0);
      expect((await count(hr, entityIds)).withoutShift).toBe(staff.counts.missing?.shift);
    }
  });

  it('adds up to everyone on the staff, as the table owner counts them', async () => {
    for (const entityIds of [[E], [OTHER], [...ALL_ENTITY_IDS]]) {
      const answer = await count(hr, entityIds);
      const [staff] = await asMigrator(
        (m) => m<{ all: number; none: number }[]>`
          select count(*)::int as all, count(*) filter (where shift_id is null)::int as none
            from employees where active and entity_id = any (${entityIds})`,
      );
      expect(answer.withoutShift).toBe(staff?.none);
      expect(answer.shifts.reduce((sum, s) => sum + s.people, 0) + answer.withoutShift).toBe(
        staff?.all,
      );
    }
  });

  it('a count that failed is thrown, never 0; a shift nobody works says 0', async () => {
    expect(ours(await count(hr)).idle).toBe(0);
    const failed = executeQuery(hr, {}, async (ctx) => {
      // The transaction is broken by an earlier failure, as by a lost connection.
      await ctx.tx.execute(sql`select 1 / 0`).catch(() => undefined);
      return countShiftPeople(ctx);
    });
    expect(await refusal(failed)).not.toBe('answered');
    // A shift made after the count is not named, so it is not taken for one nobody works.
    const before = await count(hr);
    const later = await run<ShiftDto>(setShift, shift(E, 'Later'));
    expect(before.shifts.map((s) => s.shiftId)).not.toContain(later.id);
    expect((await count(hr)).shifts).toContainEqual({ shiftId: later.id, people: 0 });
  });

  it('answers HR and the Executive alone, each for the companies they act in', async () => {
    const answers = new Set<RoleKey>(['executive', 'hr_admin']);
    const none = { shared: undefined, own: undefined, others: undefined };
    const byCompanies: [number[], Record<string, number | undefined>][] = [
      [[E], { shared: 2, own: 1, others: undefined }],
      [[OTHER], { shared: 1, own: undefined, others: 1 }],
      [[E, OTHER], { shared: 3, own: 1, others: 1 }],
      // Another company's reader reads the shared shift, with nobody of these companies on it.
      [[1], { ...none, shared: 0 }],
    ];
    for (const role of ROLE_KEYS) {
      for (const [entityIds, expected] of byCompanies) {
        const read = count(principalFor(role, entityIds)).then(
          (c) => {
            const found = ours(c);
            return { shared: found.shared, own: found.own, others: found.others };
          },
          (e: unknown) => (e as { code?: unknown }).code,
        );
        expect({ role, entityIds, found: await read }).toEqual({
          role,
          entityIds,
          found: answers.has(role) ? expected : 'forbidden',
        });
      }
    }
  });

  it('refuses a company outside the reader’s own', async () => {
    const hrOfE = principalFor('hr_admin', [E]);
    expect(await refusal(count(hrOfE, [OTHER]))).toBe('forbidden');
    expect(await refusal(count(hrOfE, [E, OTHER]))).toBe('forbidden');
    expect(await refusal(count(hrOfE, [E]))).toBe('answered');
  });
});

describe('the incentive rule in force is the month’s close’s', () => {
  const C = OTHER;
  /** The months held against the close: a year and more, so one turn of the year at least. */
  const MONTHS = 14;
  const now = new Date();
  const thisMonth = incentiveMonthAt(now);
  const month = (ahead: number): string => {
    const [year = 0, of = 1] = thisMonth.split('-').map(Number);
    return new Date(Date.UTC(year, of - 1 + ahead, 1)).toISOString().slice(0, 7);
  };

  /** A step of a history: a rule published, or stopped, from so many months ahead. */
  type Step = { from: number } | { stopFrom: number };
  const HISTORIES: Record<string, Step[]> = {
    'one from this month': [{ from: 0 }],
    'one to come': [{ from: 3 }],
    'two of one month': [{ from: 1 }, { from: 1 }],
    'a later version that starts earlier': [{ from: 6 }, { from: 2 }],
    'a stop now': [{ from: 0 }, { stopFrom: 0 }],
    'a stop to come': [{ from: 0 }, { stopFrom: 4 }],
    'a rule after a stop': [{ from: 0 }, { stopFrom: 2 }, { from: 5 }],
    'a stop from before a rule to come': [{ from: 0 }, { from: 7 }, { stopFrom: 3 }],
  };
  /** The roles and metrics given a history, one each, and more at random for the rest. */
  const ROLES: StaffRoleKey[] = ['store_manager', 'field_engineer', 'accounts', 'project_manager'];
  const METRICS: TargetMetric[] = ['calls', 'qualified', 'orders', 'kw'];
  const PAIRS = ROLES.flatMap((roleKey) => METRICS.map((metric) => ({ roleKey, metric })));

  const made: IncentiveRuleDto[] = [];

  /** A few numbers from a seed, the same on every run (a Lehmer sequence). */
  function numbers(seed: number): () => number {
    let state = seed + 1;
    return () => (state = (state * 48_271) % 2_147_483_647);
  }

  function randomHistory(seed: number): Step[] {
    const next = numbers(seed);
    const steps: Step[] = [];
    let live = false;
    for (let i = 0; i < 6; i++) {
      const ahead = next() % 9;
      const stops: boolean = live && next() % 3 === 0;
      steps.push(stops ? { stopFrom: ahead } : { from: ahead });
      live = !stops;
    }
    return steps;
  }

  beforeAll(async () => {
    const histories = Object.values(HISTORIES);
    for (const [i, pair] of PAIRS.entries()) {
      let newest: number | null = null;
      for (const step of histories[i] ?? randomHistory(i)) {
        const version: IncentiveRuleDto =
          'from' in step || newest === null
            ? await run<IncentiveRuleDto>(publishIncentiveRule, {
                entityId: C,
                ...pair,
                mode: 'flat',
                releaseOn: 'month_confirmed',
                effectiveFrom: month('from' in step ? step.from : 0),
                slabs: [{ fromPct: '50', perUnit: '1.00' }],
                expectedVersion: newest,
              })
            : await run<IncentiveRuleDto>(archiveIncentiveRule, {
                entityId: C,
                ...pair,
                effectiveFrom: month(step.stopFrom),
                expectedVersion: newest,
              });
        newest = version.version;
        made.push(version);
      }
    }
  });

  // The rules are append-only to every request role: the table owner takes this file's out again.
  afterAll(async () => {
    const ids = made.map((r) => r.id);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from incentive_rule_slabs where rule_id = any (${ids}::uuid[])`;
        await tx`delete from incentive_rules where id = any (${ids}::uuid[])`;
      }),
    );
  });

  /** The live rules the month's close goes by, by their ids. */
  async function closeRules(of: string): Promise<string[]> {
    const workers = { ...principalFor('system:workers', [C]), id: SYSTEM_WORKERS_PRINCIPAL_ID };
    const [row] = (await asPrincipal(workers, ({ tx }) =>
      tx.execute(
        sql`select app.incentive_close_facts(${C}::smallint, ${`${of}-01`}::date) -> 'rules' as rules`,
      ),
    )) as unknown as { rules: { id: string }[] }[];
    if (row === undefined) throw new Error('the close answered nothing');
    return row.rules.map((r) => r.id).sort();
  }

  it('month by month, for every history and a year and more ahead', async () => {
    const { rules } = await executeQuery(hr, {}, (ctx) => listIncentiveRules(ctx, { entityId: C }));
    expect(rules.length).toBeGreaterThanOrEqual(made.length);
    const paid = new Set<string>();
    for (let ahead = 0; ahead < MONTHS; ahead++) {
      const of = month(ahead);
      const facts = await closeRules(of);
      const inForce = incentiveRuleStandings(rules, of).flatMap((s) =>
        s.inForce === null || s.inForce.archived ? [] : [s.inForce.id],
      );
      expect({ of, rules: inForce.sort() }).toEqual({ of, rules: facts });
      for (const id of facts) paid.add(id);
    }
    // What the page says of the months to come is what the close does then.
    const today = incentiveRuleStandings(rules, thisMonth);
    const coming = today.flatMap((s) => s.coming).filter((r) => !r.archived);
    const neverBegan = today.flatMap((s) => s.neverBegan);
    expect(coming.length).toBeGreaterThan(0);
    expect(neverBegan.length).toBeGreaterThan(0);
    expect(coming.filter((r) => !paid.has(r.id))).toEqual([]);
    expect(neverBegan.filter((r) => paid.has(r.id))).toEqual([]);
  });
});
