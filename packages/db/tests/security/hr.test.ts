import { newId, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AGENT_PRINCIPAL_SEED,
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testTag,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

/**
 * HR1 (docs/03-roadmap-appendix/phase5.md §5, SECURITY §3.2): the rules the database holds
 * whatever writes, beside the role × company matrix's reads. Employees are written only by
 * hr.employee.write; a leave decision is an approver's in scope and never on their own leave; a
 * balance's movements are append-only, and `use` comes only from the approval that made it, once.
 * The people and rows are this file's own, in company 2.
 */

const E = 2;
const tag = testTag(6);

let hr: Principal;
let gm: Principal;
let lead: Principal;
let caller: Principal;
let other: Principal;
let shiftId: string;
let typeId: string;
let leadEmployee: string;
let callerEmployee: string;
let otherEmployee: string;

/** The database's own error, whether thrown bare or wrapped by Drizzle. */
async function failure(promise: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const code = (cause as { code?: unknown }).code;
    return {
      ...(typeof code === 'string' ? { code } : {}),
      message: cause instanceof Error ? cause.message : String(cause),
    };
  }
  throw new Error('expected the statement to fail');
}

async function person(role: Parameters<typeof createTestPrincipal>[0]): Promise<Principal> {
  const user = await createTestUser([{ entityId: E, roleKey: role }]);
  return createTestPrincipal(role, [E], { id: user.id });
}

/** A leave request written as the migrator, waiting. */
async function waitingRequest(employeeId: string, day: string, requestedBy: string) {
  const id = newId();
  await asMigrator(
    (m) => m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                                          to_date, days, requested_by)
             values (${id}, ${E}, ${employeeId}, ${typeId}, ${day}, ${day}, 1, ${requestedBy})`,
  );
  return id;
}

/** Fires a decision on a request as `principal`, straight through the table. */
function decide(principal: Principal, id: string, state: string) {
  return asPrincipal(principal, ({ tx }) =>
    tx.execute(sql`update leave_requests
                      set state = ${state}, decided_by = ${principal.id}, decided_at = now(),
                          updated_by = ${principal.id}
                    where id = ${id}`),
  );
}

async function visible(principal: Principal, table: string, ids: string[]): Promise<string[]> {
  return asPrincipal(principal, async ({ tx }) => {
    const rows = (await tx.execute(
      sql`select id::text as id from ${sql.identifier(table)}
           where id::text = any(string_to_array(${ids.join(',')}, ','))`,
    )) as unknown as { id: string }[];
    return rows.map((r) => r.id).sort();
  });
}

beforeAll(async () => {
  hr = await person('hr_admin');
  gm = await person('general_manager');
  lead = await person('sales_team_lead');
  caller = await person('tele_caller_cc');
  other = await person('tele_caller_lc');
  shiftId = newId();
  typeId = newId();
  [leadEmployee, callerEmployee, otherEmployee] = [newId(), newId(), newId()];
  await asMigrator(async (m) => {
    await m`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                weekly_off_days, created_by)
            values (${shiftId}, ${E}, ${`Security ${tag}`}, '09:30', '18:00', 30, 10, '{7}', ${hr.id})`;
    await m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                     created_by)
            values (${typeId}, ${E}, ${`Security leave ${tag}`}, 10, false, true, ${hr.id})`;
    await m`insert into employees (id, entity_id, user_id, name, manager_id, shift_id, joined_on,
                                   created_by) values
      (${leadEmployee}, ${E}, ${lead.id}, 'security lead', null, ${shiftId}, '2030-01-01', ${hr.id}),
      (${callerEmployee}, ${E}, ${caller.id}, 'security caller', ${leadEmployee}, ${shiftId}, '2030-01-01', ${hr.id}),
      (${otherEmployee}, ${E}, ${other.id}, 'security other', null, ${shiftId}, '2030-01-01', ${hr.id})`;
  });
});

describe('HR1 reads', () => {
  it('fail closed with no request context', async () => {
    for (const table of ['employees', 'leave_requests', 'leave_balances', 'shifts', 'holidays']) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: rows[0]?.n }).toEqual({ table, n: 0 });
    }
  });

  it('a person reads their own record, a team lead the people they manage, the GM and HR all', async () => {
    const all = [leadEmployee, callerEmployee, otherEmployee];
    expect(await visible(caller, 'employees', all)).toEqual([callerEmployee]);
    expect(await visible(lead, 'employees', all)).toEqual([leadEmployee, callerEmployee].sort());
    expect(await visible(gm, 'employees', all)).toEqual([...all].sort());
    expect(await visible(hr, 'employees', all)).toEqual([...all].sort());
  });

  it('a manager who left no longer reads the people they managed', async () => {
    const before = await visible(lead, 'employees', [callerEmployee]);
    expect(before).toEqual([callerEmployee]);
    // With a last day still to come, today included, the manager works as before.
    for (const ahead of [0, 30]) {
      await asMigrator(
        (m) => m`update employees set active = false, joined_on = '2020-01-01',
                        left_on = (now() at time zone 'Asia/Kolkata')::date + ${ahead}::int
                  where id = ${leadEmployee}`,
      );
      expect(await visible(lead, 'employees', [callerEmployee])).toEqual([callerEmployee]);
    }
    await asMigrator(
      (m) =>
        m`update employees set active = false, joined_on = '2020-01-01', left_on = '2025-01-01'
             where id = ${leadEmployee}`,
    );
    try {
      expect(await visible(lead, 'employees', [callerEmployee])).toEqual([]);
    } finally {
      await asMigrator(
        (m) => m`update employees set active = true, left_on = null where id = ${leadEmployee}`,
      );
    }
  });
});

describe('HR1 writes', () => {
  it('only hr.employee.write adds or changes an employee', async () => {
    const insert = (p: Principal) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into employees (id, entity_id, name, joined_on, created_by)
                       values (${newId()}, ${E}, 'security added', '2030-01-01', ${p.id})`),
      );
    expect((await failure(insert(gm))).code).toBe('42501');
    expect((await failure(insert(caller))).code).toBe('42501');
    await expect(insert(hr)).resolves.toBeDefined();
    // The GM reads the record but may not change it: the update finds no row.
    const changed = await asPrincipal(gm, async ({ tx }) =>
      tx.execute(sql`update employees set name = 'renamed', updated_by = ${gm.id}
                      where id = ${otherEmployee} returning id`),
    );
    expect(changed as unknown as unknown[]).toHaveLength(0);
    // Nobody moves a record to another company.
    expect(
      (
        await failure(
          asPrincipal(hr, ({ tx }) =>
            tx.execute(sql`update employees set entity_id = 1 where id = ${otherEmployee}`),
          ),
        )
      ).code,
    ).toBe('42501');
  });

  it('a person asks only for their own leave, of a type of their company', async () => {
    const ask = (p: Principal, employeeId: string, leaveType = typeId) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into leave_requests (id, entity_id, employee_id, leave_type_id,
                                                   from_date, to_date, days, requested_by)
                       values (${newId()}, ${E}, ${employeeId}, ${leaveType}, '2032-01-05',
                               '2032-01-05', 1, ${p.id})`),
      );
    expect((await failure(ask(caller, otherEmployee))).code).toBe('42501');
    const foreignType = newId();
    await asMigrator(
      (m) => m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward,
                                        is_paid, created_by)
               values (${foreignType}, 1, ${`Foreign ${tag}`}, 1, false, false, ${hr.id})`,
    );
    expect((await failure(ask(caller, callerEmployee, foreignType))).code).toBe('42501');
    await expect(ask(caller, callerEmployee)).resolves.toBeDefined();
    // A second request over the same day is refused.
    expect((await failure(ask(caller, callerEmployee))).code).toBe('23P01');
  });

  it('nobody approves their own leave, and a team lead decides only for the people they manage', async () => {
    const leads = await waitingRequest(leadEmployee, '2032-02-02', lead.id);
    expect((await failure(decide(lead, leads, 'approved'))).code).toBe('42501');
    const others = await waitingRequest(otherEmployee, '2032-02-03', other.id);
    // The lead cannot even see the request of someone they do not manage.
    await decide(lead, others, 'approved');
    expect(await visible(hr, 'leave_requests', [others])).toEqual([others]);
    const [state] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from leave_requests where id = ${others}`,
    );
    expect(state?.state).toBe('requested');
    // A caller cannot decide, even on a request they can read.
    const callers = await waitingRequest(callerEmployee, '2032-02-04', caller.id);
    expect((await failure(decide(caller, callers, 'approved'))).code).toBe('42501');
    // The lead approves for the caller they manage, as themselves only.
    await decide(lead, callers, 'approved');
    const [after] = await asMigrator(
      (m) =>
        m<
          { state: string; decided_by: string }[]
        >`select state, decided_by from leave_requests where id = ${callers}`,
    );
    expect(after).toEqual({ state: 'approved', decided_by: lead.id });
    // A decided request does not go back.
    expect((await failure(decide(lead, callers, 'requested'))).code).toBe('42501');
  });

  it('the person who asked cancels a waiting request; an approver does not', async () => {
    const asked = await waitingRequest(callerEmployee, '2032-03-02', caller.id);
    expect((await failure(decide(lead, asked, 'cancelled'))).code).toBe('42501');
    await decide(caller, asked, 'cancelled');
    const [row] = await asMigrator(
      (m) => m<{ state: string }[]>`select state from leave_requests where id = ${asked}`,
    );
    expect(row?.state).toBe('cancelled');
  });

  it('a balance takes an approval once, by its approver, for its days; movements never change', async () => {
    const asked = await waitingRequest(callerEmployee, '2032-04-06', caller.id);
    await decide(lead, asked, 'approved');
    const use = (p: Principal, days: number) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind,
                                                   days, leave_request_id, created_by)
                       values (${newId()}, ${E}, ${callerEmployee}, ${typeId}, 'use', ${days},
                               ${asked}, ${p.id})`),
      );
    // Someone other than the approver, or the wrong number of days, is refused.
    expect((await failure(use(gm, -1))).code).toBe('42501');
    expect((await failure(use(lead, -3))).code).toBe('42501');
    await expect(use(lead, -1)).resolves.toBeDefined();
    expect((await failure(use(lead, -1))).code).toBe('23505');
    // A grant is HR's, with a reason; nobody changes or removes a movement.
    const grant = (p: Principal, reason: string | null) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind,
                                                   days, reason, created_by)
                       values (${newId()}, ${E}, ${callerEmployee}, ${typeId}, 'grant', 5,
                               ${reason}, ${p.id}) returning id`),
      );
    expect((await failure(grant(lead, 'not theirs'))).code).toBe('42501');
    expect((await failure(grant(hr, null))).code).toBe('23514');
    const [made] = (await grant(hr, 'opening balance')) as unknown as { id: string }[];
    expect(made).toBeDefined();
    expect(
      (
        await failure(
          asMigrator((m) => m`update leave_balances set days = 50 where id = ${made?.id ?? ''}`),
        )
      ).message,
    ).toMatch(/append-only/);
    expect(
      (await failure(asMigrator((m) => m`delete from leave_balances where id = ${made?.id ?? ''}`)))
        .message,
    ).toMatch(/append-only/);
  });

  it('a group setting is written only in a request covering every company', async () => {
    const insertShift = (p: Principal) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min,
                                           grace_min, created_by)
                       values (${newId()}, null, ${`Group security ${testTag(6)}`}, '09:00',
                               '17:00', 30, 10, ${p.id})`),
      );
    expect((await failure(insertShift(hr))).code).toBe('42501');
    const hrEverywhere = await createTestPrincipal('hr_admin', ALL_ENTITY_IDS, { id: hr.id });
    await expect(insertShift(hrEverywhere)).resolves.toBeDefined();
    expect((await failure(insertShift(gm))).code).toBe('42501');
  });
});

describe('approved leave cancelled by HR, straight through the table', () => {
  let secondHr: Principal;
  let exec: Principal;
  let hrEmployee: string;

  beforeAll(async () => {
    secondHr = await person('hr_admin');
    exec = await person('executive');
    hrEmployee = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into employees (id, entity_id, user_id, name, manager_id, shift_id, joined_on, created_by)
               values (${hrEmployee}, ${E}, ${hr.id}, 'security hr', null, ${shiftId}, '2030-01-01', ${secondHr.id})`,
    );
  });

  /** Leave of five days, Monday to Friday, approved by the GM with its days taken. */
  async function approvedLeave(monday: string, employeeId = callerEmployee): Promise<string> {
    const [leave, movement] = [newId(), newId()];
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                   days, state, requested_by, decided_by, decided_at)
                 values (${leave}, ${E}, ${employeeId}, ${typeId}, ${monday}, ${monday}::date + 4, 5,
                   'approved', ${secondHr.id}, ${gm.id}, now())`;
        await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                   leave_request_id, created_by)
                 values (${movement}, ${E}, ${employeeId}, ${typeId}, 'use', -5, ${leave}, ${gm.id})`;
      }),
    );
    return leave;
  }

  /** The columns a cancellation writes, each replaced by `more` where a case bends a rule. */
  const cancelling = (who: Principal, more: Record<string, unknown> = {}) => ({
    state: 'cancelled',
    withdrawn_by: who.id,
    withdrawn_at: new Date().toISOString(),
    withdraw_reason: 'security reason',
    updated_by: who.id,
    ...more,
  });
  const write = (who: Principal, leave: string, set: Record<string, unknown>) =>
    asPrincipal(who, async ({ tx }) => {
      const columns = Object.entries({
        ...set,
        ...('approved_to_date' in set ? {} : { approved_to_date: sql`to_date` }),
      }).map(([name, value]) => sql`${sql.identifier(name)} = ${value}`);
      const rows = await tx.execute(
        sql`update leave_requests set ${sql.join(columns, sql`, `)} where id = ${leave} returning id`,
      );
      return (rows as unknown as unknown[]).length;
    });
  const giveBack = (who: Principal, leave: string, days: number, employeeId = callerEmployee) =>
    asPrincipal(who, ({ tx }) =>
      tx.execute(sql`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                                                 leave_request_id, reason, created_by)
                     values (${newId()}, ${E}, ${employeeId}, ${typeId}, 'return', ${days}, ${leave},
                             'security reason', ${who.id})`),
    );
  const refused = async (attempt: Promise<unknown>) => (await failure(attempt)).code;

  it('only HR and an Executive cancel it: the approver, the manager and the person do not', async () => {
    const leave = await approvedLeave('2034-01-02');
    for (const who of [gm, lead, caller]) {
      expect({ who: who.roleKey, code: await refused(write(who, leave, cancelling(who))) }).toEqual(
        { who: who.roleKey, code: '42501' },
      );
    }
    // Someone who does not read the row changes nothing.
    expect(await write(other, leave, cancelling(other))).toBe(0);
    // HR acting for another company finds no such leave.
    const elsewhere = await createTestPrincipal('hr_admin', [1], { id: hr.id });
    expect(await write(elsewhere, leave, cancelling(elsewhere))).toBe(0);
    expect(await write(hr, leave, cancelling(hr))).toBe(1);
    // Once cancelled it changes no more.
    expect(await refused(write(hr, leave, cancelling(hr)))).toBe('42501');
    expect(await refused(write(exec, leave, { state: 'approved' }))).toBe('42501');
  });

  it("never one's own leave", async () => {
    const leave = await approvedLeave('2034-01-09', hrEmployee);
    expect(await refused(write(hr, leave, cancelling(hr)))).toBe('42501');
    expect(
      await refused(
        write(hr, leave, cancelling(hr, { state: 'approved', to_date: '2034-01-10', days: 2 })),
      ),
    ).toBe('42501');
    expect(await write(exec, leave, cancelling(exec))).toBe(1);
  });

  it('only shorter, from its end, with the approval and the approved last day kept', async () => {
    const leave = await approvedLeave('2034-01-16');
    const shorter = (more: Record<string, unknown>) =>
      write(
        hr,
        leave,
        cancelling(hr, { state: 'approved', to_date: '2034-01-18', days: 3, ...more }),
      );
    const bent: Record<string, Record<string, unknown>> = {
      'a later last day': { to_date: '2034-01-21', days: 5 },
      'the same last day with fewer days': { to_date: '2034-01-20', days: 3 },
      'a last day before the first': { to_date: '2034-01-15', days: 1 },
      'more days': { days: 6 },
      'more days than the dates kept': { to_date: '2034-01-17', days: 3 },
      'no day left': { days: 0 },
      'the approver changed': { decided_by: hr.id },
      'the note changed': { decision_note: 'rewritten' },
      'someone else named': { withdrawn_by: exec.id },
      'no reason': { withdraw_reason: null },
      'another approved last day': { approved_to_date: '2034-01-19' },
    };
    for (const [rule, more] of Object.entries(bent)) {
      expect({ rule, code: await refused(shorter(more)) }).toEqual({ rule, code: '42501' });
    }
    // Cancelled whole, it keeps its days.
    expect(
      await refused(write(hr, leave, cancelling(hr, { to_date: '2034-01-18', days: 3 }))),
    ).toBe('42501');
    // The days alone, or the first day, by nobody.
    expect(await refused(write(hr, leave, { days: 4, updated_by: hr.id }))).toBe('42501');
    expect(await refused(write(hr, leave, { from_date: '2034-01-17' }))).toBe('42501');
    expect(await shorter({})).toBe(1);
    // A holiday added since inside the days kept goes back as well.
    const holiday = await approvedLeave('2034-07-17');
    expect(
      await write(
        hr,
        holiday,
        cancelling(hr, { state: 'approved', to_date: '2034-07-19', days: 2 }),
      ),
    ).toBe(1);
  });

  it('the columns of a cancellation are set on no waiting request, nor by a decision', async () => {
    const asked = await waitingRequest(callerEmployee, '2034-01-23', caller.id);
    expect(await refused(write(hr, asked, cancelling(hr)))).toBe('42501');
    expect(
      await refused(
        write(
          gm,
          asked,
          cancelling(gm, { state: 'approved', decided_by: gm.id, decided_at: 'now' }),
        ),
      ),
    ).toBe('42501');
  });

  it('the days given back add up to those cancelled, once', async () => {
    const leave = await approvedLeave('2034-02-06');
    // Nothing was cancelled yet.
    expect(await refused(giveBack(hr, leave, 5))).toBe('23514');
    await write(hr, leave, cancelling(hr, { state: 'approved', to_date: '2034-02-08', days: 3 }));
    for (const days of [1, 3, 5]) expect(await refused(giveBack(hr, leave, days))).toBe('23514');
    expect(await refused(giveBack(hr, leave, -2))).toBe('23514');
    // Not by whoever did not cancel it, nor by someone who is not HR.
    expect(await refused(giveBack(secondHr, leave, 2))).toBe('42501');
    for (const who of [gm, lead, caller])
      expect(await refused(giveBack(who, leave, 2))).toBe('42501');
    // Nor to somebody else's balance.
    expect(await refused(giveBack(hr, leave, 2, otherEmployee))).toBe('23514');
    await giveBack(hr, leave, 2);
    expect(await refused(giveBack(hr, leave, 2))).toBe('23514');
    await write(exec, leave, cancelling(exec, { approved_to_date: '2034-02-10' }));
    expect(await refused(giveBack(exec, leave, 5))).toBe('23514');
    await giveBack(exec, leave, 3);
    expect(await refused(giveBack(exec, leave, 3))).toBe('23514');
    const [sum] = await asMigrator(
      (m) => m<{ n: number }[]>`select sum(days)::int as n from leave_balances
                                 where leave_request_id = ${leave}`,
    );
    expect(sum?.n).toBe(0);
  });

  it('two returns written at once: one stands', async () => {
    const leave = await approvedLeave('2034-02-13');
    await write(hr, leave, cancelling(hr));
    const both = await Promise.allSettled([giveBack(hr, leave, 5), giveBack(hr, leave, 5)]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('whoever typed a request does not approve it; HR takes back only what HR asked for', async () => {
    const byHr = await waitingRequest(callerEmployee, '2034-03-06', hr.id);
    expect(await refused(decide(hr, byHr, 'approved'))).toBe('42501');
    const byExec = await waitingRequest(callerEmployee, '2034-03-07', exec.id);
    expect(await refused(decide(exec, byExec, 'approved'))).toBe('42501');
    await decide(secondHr, byHr, 'approved');
    await decide(lead, byExec, 'approved');
    // A colleague takes back a request HR typed, never one the person made.
    const again = await waitingRequest(callerEmployee, '2034-03-08', hr.id);
    expect(await refused(decide(gm, again, 'cancelled'))).toBe('42501');
    await decide(secondHr, again, 'cancelled');
    const theirs = await waitingRequest(callerEmployee, '2034-03-09', caller.id);
    expect(await refused(decide(secondHr, theirs, 'cancelled'))).toBe('42501');
    const states = await asMigrator(
      (m) => m<{ state: string }[]>`select state from leave_requests
                                     where id in (${byHr}, ${byExec}, ${again}, ${theirs}) order by from_date`,
    );
    expect(states.map((r) => r.state)).toEqual(['approved', 'approved', 'cancelled', 'requested']);
  });

  // `right-deciders.test.ts` asks this function with ids that name nothing, so it meets only the
  // refusal; these ask on a real row. The approval's guard reads it as `and not (the answer)`: only
  // `true` lets someone approve what they typed, and so would a null; a false or a refusal does not.
  describe('whether somebody may approve alone', () => {
    // The seed's own agent: `fail-closed.test.ts` counts the agents, so none is added here.
    const AGENT = AGENT_PRINCIPAL_SEED.find((a) => a.roleKey === 'agent:chief')?.id ?? '';
    const sole = async (who: Principal, id: string, set: Record<string, string> = {}) => {
      try {
        return await asPrincipal(who, async ({ tx }) => {
          for (const [name, value] of Object.entries(set))
            await tx.execute(sql`select set_config(${name}, ${value}, true)`);
          const [row] = (await tx.execute(
            sql`select app.leave_sole_approver(${id}::uuid) as sole`,
          )) as unknown as { sole: boolean | null }[];
          return String(row?.sole);
        });
      } catch (e) {
        return (await failure(Promise.reject(e as Error))).code;
      }
    };
    /** What approving the request itself does: the refusal's code, or how many rows it changed. */
    const approving = async (who: Principal, id: string) => {
      try {
        return ((await decide(who, id, 'approved')) as unknown as unknown[]).length;
      } catch (e) {
        return (await failure(Promise.reject(e as Error))).code;
      }
    };
    const stateOf = async (id: string) => {
      const [row] = await asMigrator(
        (m) => m<{ state: string }[]>`select state from leave_requests where id = ${id}`,
      );
      return row?.state;
    };

    it('is refused to whoever may not ask, who approves nothing either', async () => {
      const strangers: Record<string, Principal> = {
        'a person without the right': caller,
        'HR acting for another company': await createTestPrincipal('hr_admin', [1], { id: hr.id }),
        'an Executive of another company': await createTestPrincipal('executive', [1]),
        'an agent': principalFor('agent:chief', [E], { id: AGENT }),
      };
      for (const [i, [who, principal]] of Object.entries(strangers).entries()) {
        const asked = await waitingRequest(callerEmployee, `2034-04-1${String(i)}`, principal.id);
        expect({ who, answer: await sole(principal, asked) }).toEqual({ who, answer: '42501' });
        const done = await approving(principal, asked);
        expect({ who, approved: done === '42501' || done === 0 ? 'nothing' : done }).toEqual({
          who,
          approved: 'nothing',
        });
        expect(await stateOf(asked)).toBe('requested');
      }
      const asked = await waitingRequest(callerEmployee, '2034-03-14', exec.id);
      expect(
        await refused(withoutContext(sql`select app.leave_sole_approver(${asked}::uuid)`)),
      ).toBe('42501');
      // A request that is not there is refused as one of another company is.
      expect(await sole(exec, newId())).toBe('42501');
    });

    it('is no while someone else may, and for anyone who is no Executive there', async () => {
      const agent = principalFor('agent:chief', [E], { id: AGENT, permissions: gm.permissions });
      // An Executive's settings without the role in this company, as the database holds it.
      const inName = await createTestPrincipal('executive', [E]);
      for (const [i, who] of [exec, hr, gm, lead, inName, agent].entries()) {
        const asked = await waitingRequest(callerEmployee, `2034-05-1${String(i)}`, who.id);
        expect({ who: who.roleKey, answer: await sole(who, asked) }).toEqual({
          who: who.roleKey,
          answer: 'false',
        });
        expect({ who: who.roleKey, code: await approving(who, asked) }).toEqual({
          who: who.roleKey,
          code: '42501',
        });
        expect(await stateOf(asked)).toBe('requested');
      }
    });

    it('is never left open, whatever the request lacks', async () => {
      const asked = await waitingRequest(callerEmployee, '2034-03-16', exec.id);
      const answers = {
        'app.team_id': 'false',
        'app.role': 'false',
        'app.user_id': '42501',
        'app.entity_ids': '42501',
        'app.permissions': '42501',
      };
      for (const [name, answer] of Object.entries(answers))
        expect({ name, answer: await sole(exec, asked, { [name]: '' }) }).toEqual({ name, answer });
    });
  });
});
