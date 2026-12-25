import {
  type EmployeeDto,
  type LeaveRequestDto,
  type LeaveTypeDto,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { createEmployee, deactivateEmployee } from '../../src/commands/hr/employees';
import { approveLeave, requestLeave } from '../../src/commands/hr/leave';
import { setLeaveType } from '../../src/commands/hr/settings';
import { getMyExpenses } from '../../src/queries/finance/expenses';
import { getHrChoices, getLeaveScreen, readLeaveRequest } from '../../src/queries/hr/hr';
import { whoDecides, type Decided } from '../../src/hr/who-decides';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { asShownNow } from '../schedule-shown';

// Who decides a person's leave and expense claims now (docs/runs/phase7/fu-booked-and-away.md, W38):
// the manager on their staff record, where that role may decide and they are at work, else the
// General Manager, else an Executive; what HR asks for themselves, an Executive. The one rule
// (`app.who_decides()`) is what every place that names somebody reads. Other files leave people of
// their own in company 2, so a test asks that its own are among the answer or are not, and by what
// right.

const E = 2;
const OTHER = 1;
const TAG = testTag(6);
const TODAY = istCalendarDate(new Date());

let exec: Principal;
let hr: Principal;
let gm: Principal;
let leaveType: LeaveTypeDto;
const people: string[] = [];

async function press<T>(who: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return (await executeCommand(who, {}, command, await asShownNow(command, input))) as T;
}
type Page<T> = Parameters<typeof executeQuery<T>>[2];
const read = <T>(who: Principal, page: Page<T>): Promise<T> => executeQuery(who, {}, page);

async function person(role: RoleKey, companies: number[] = [E]): Promise<Principal> {
  const user = await createTestUser(
    companies.map((entityId) => ({ entityId, roleKey: role })),
    { name: `Decides ${role} ${TAG}` },
  );
  people.push(user.id);
  return createTestPrincipal(role, companies, { id: user.id });
}
interface Staffed {
  who: Principal;
  employeeId: string;
}
async function onStaff(who: Principal, managerId?: string, entityId = E): Promise<Staffed> {
  const made = await press<EmployeeDto>(hr, createEmployee, {
    entityId,
    name: `Decides ${TAG} ${who.roleKey}`,
    userId: who.id,
    managerId: managerId ?? null,
    joinedOn: '2020-01-01',
  });
  return { who, employeeId: made.id };
}
const engineerUnder = async (managerId?: string) =>
  onStaff(await person('field_engineer'), managerId);
const awayToday = async (someone: Staffed) => {
  const asked = await press<LeaveRequestDto>(someone.who, requestLeave, {
    employeeId: someone.employeeId,
    leaveTypeId: leaveType.id,
    fromDate: TODAY,
    toDate: TODAY,
  });
  await press(exec, approveLeave, { id: asked.id });
};

interface Answer {
  ids: string[];
  how: string[];
}
/** The rule itself, for a person's staff record, with what `first` does to the company undone after. */
async function rule(
  employeeId: string,
  permission: Decided = 'hr.leave.approve',
  first?: (sql: Parameters<Parameters<typeof asMigrator>[0]>[0]) => Promise<unknown>,
): Promise<Answer> {
  let answer: Answer | undefined;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (first !== undefined) await first(tx as never);
      const rows = await tx<{ user_id: string; how: string }[]>`
        select d.user_id, d.how
          from employees e
         cross join lateral app.who_decides(e.entity_id, e.user_id, e.manager_id, ${permission}) d
         where e.id = ${employeeId}`;
      answer = { ids: rows.map((r) => r.user_id), how: [...new Set(rows.map((r) => r.how))] };
      throw new Error('undone');
    }),
  ).catch((e: unknown) => {
    if ((e as Error).message !== 'undone') throw e;
  });
  if (answer === undefined) throw new Error('the rule did not answer');
  return answer;
}
const noGeneralManager = (m: Parameters<Parameters<typeof asMigrator>[0]>[0]) =>
  m`delete from user_entity_roles where entity_id = ${E}
      and role_id in (select id from roles where key = 'general_manager')`;

beforeAll(async () => {
  exec = await person('executive', [...ALL_ENTITY_IDS]);
  hr = await person('hr_admin', [...ALL_ENTITY_IDS]);
  gm = await person('general_manager');
  leaveType = await press<LeaveTypeDto>(hr, setLeaveType, {
    entityId: null,
    name: `Decides ${TAG}`,
    daysPerYear: 12,
    carriesForward: false,
    paid: true,
  });
});
afterAll(async () => {
  await asMigrator((m) => m`delete from user_entity_roles where user_id = any (${people}::uuid[])`);
  await closeDb();
});

describe('who decides now (app.who_decides())', () => {
  it('the manager at work, whose role may decide', async () => {
    const lead = await onStaff(await person('sales_team_lead'));
    const { employeeId } = await engineerUnder(lead.employeeId);
    for (const permission of ['hr.leave.approve', 'finance.expense.approve'] as const) {
      expect(await rule(employeeId, permission)).toEqual({ ids: [lead.who.id], how: ['manager'] });
    }
  });

  it('a manager away or gone gives way to the General Manager, and has it again once back', async () => {
    const lead = await onStaff(await person('sales_team_lead'));
    const { employeeId } = await engineerUnder(lead.employeeId);
    await awayToday(lead);
    const away = await rule(employeeId);
    expect(away.how).toEqual(['general_manager']);
    expect(away.ids).toContain(gm.id);
    // Once the leave is over it is theirs again.
    expect(
      await rule(employeeId, 'hr.leave.approve', async (m) => {
        await m`set local session_replication_role = replica`;
        await m`delete from leave_requests where employee_id = ${lead.employeeId}`;
      }),
    ).toEqual({ ids: [lead.who.id], how: ['manager'] });

    const leaver = await onStaff(await person('sales_team_lead'));
    const { employeeId: theirs } = await engineerUnder(leaver.employeeId);
    const gone = await rule(
      theirs,
      'hr.leave.approve',
      (m) =>
        m`update employees set left_on = current_date - 5, active = false where id = ${leaver.employeeId}`,
    );
    expect(gone.how).toEqual(['general_manager']);
  });

  it('leave a manager only asked for takes nothing from them', async () => {
    const lead = await onStaff(await person('sales_team_lead'));
    const { employeeId } = await engineerUnder(lead.employeeId);
    await press(lead.who, requestLeave, {
      employeeId: lead.employeeId,
      leaveTypeId: leaveType.id,
      fromDate: TODAY,
      toDate: TODAY,
    });
    expect(await rule(employeeId)).toEqual({ ids: [lead.who.id], how: ['manager'] });
  });

  it('a manager whose role may not decide: a Project Manager decides claims, and no leave', async () => {
    const pm = await onStaff(await person('project_manager'));
    const { employeeId } = await engineerUnder(pm.employeeId);
    expect(await rule(employeeId, 'finance.expense.approve')).toEqual({
      ids: [pm.who.id],
      how: ['manager'],
    });
    const leave = await rule(employeeId);
    expect(leave.how).toEqual(['general_manager']);
    expect(leave.ids).toContain(gm.id);
    expect(leave.ids).not.toContain(pm.who.id);
  });

  it('nobody named: the General Manager, and with none at work an Executive', async () => {
    const { employeeId } = await engineerUnder();
    const named = await rule(employeeId);
    expect(named.how).toEqual(['general_manager']);
    expect(named.ids).toContain(gm.id);
    const none = await rule(employeeId, 'hr.leave.approve', noGeneralManager);
    expect(none.how).toEqual(['executive']);
    expect(none.ids).toContain(exec.id);
  });

  it('the General Manager’s own request goes to another, never to them', async () => {
    const own = await onStaff(await person('general_manager'));
    const answer = await rule(own.employeeId);
    expect(answer.ids).not.toContain(own.who.id);
    const alone = await rule(
      own.employeeId,
      'hr.leave.approve',
      (m) => m`delete from user_entity_roles where entity_id = ${E} and user_id <> ${own.who.id}
                 and role_id in (select id from roles where key = 'general_manager')`,
    );
    expect(alone.how).toEqual(['executive']);
    expect(alone.ids).toContain(exec.id);
  });

  it('what HR asks for an Executive decides, whoever is their manager', async () => {
    const boss = await onStaff(await person('general_manager'));
    const colleague = await onStaff(await person('hr_admin'), boss.employeeId);
    for (const permission of ['hr.leave.approve', 'finance.expense.approve'] as const) {
      const answer = await rule(colleague.employeeId, permission);
      expect(answer.how).toEqual(['executive']);
      expect(answer.ids).toContain(exec.id);
    }
  });

  it('an Executive away still has it where nobody else is; one who left has not', async () => {
    const { employeeId } = await engineerUnder();
    const only = async (first: (m: Parameters<typeof noGeneralManager>[0]) => Promise<unknown>) =>
      rule(employeeId, 'hr.leave.approve', async (m) => {
        await noGeneralManager(m);
        await m`delete from user_entity_roles where entity_id = ${E} and user_id <> ${exec.id}
                  and role_id in (select id from roles where key = 'executive')`;
        await first(m);
      });
    expect(
      await only(
        (
          m,
        ) => m`insert into unavailability (id, entity_id, person_id, starts_at, ends_at, kind, created_by)
                 values (gen_random_uuid(), ${E}, ${exec.id}, now() - interval '1 hour',
                         now() + interval '1 day', 'training', ${exec.id})`,
      ),
    ).toEqual({ ids: [exec.id], how: ['executive'] });
    expect(
      await only((m) => m`update users set status = 'suspended' where id = ${exec.id}`),
    ).toEqual({ ids: [], how: [] });
  });

  it('is asked company by company', async () => {
    const lead = await onStaff(await person('sales_team_lead'));
    const both = await person('field_engineer', [OTHER, E]);
    const here = await onStaff(both, lead.employeeId);
    const there = await onStaff(both, undefined, OTHER);
    expect((await rule(here.employeeId)).ids).toEqual([lead.who.id]);
    expect((await rule(there.employeeId)).ids).not.toContain(lead.who.id);
  });

  it('names nobody who may not decide: each of them approves it', async () => {
    const lead = await onStaff(await person('sales_team_lead'));
    const pm = await onStaff(await person('project_manager'));
    const cases: [Staffed, Principal][] = [
      [await engineerUnder(lead.employeeId), lead.who],
      [await engineerUnder(pm.employeeId), gm],
      [await onStaff(await person('hr_admin')), exec],
    ];
    for (const [{ who, employeeId }, decider] of cases) {
      const { id } = await press<LeaveRequestDto>(who, requestLeave, {
        employeeId,
        leaveTypeId: leaveType.id,
        fromDate: '2093-06-02',
        toDate: '2093-06-02',
      });
      expect((await rule(employeeId)).ids).toContain(decider.id);
      expect(await press<LeaveRequestDto>(decider, approveLeave, { id })).toMatchObject({
        state: 'approved',
      });
    }
  });
});

describe('where it is said', () => {
  it('to the person who asks, to whoever it goes to and to whoever else may decide', async () => {
    const lead = await onStaff(await person('sales_team_lead'));
    const { who, employeeId } = await engineerUnder(lead.employeeId);
    const { id } = await press<LeaveRequestDto>(who, requestLeave, {
      employeeId,
      leaveTypeId: leaveType.id,
      fromDate: '2093-06-09',
      toDate: '2093-06-09',
    });
    const name = `Decides sales_team_lead ${TAG}`;
    const mine = await read(who, getLeaveScreen);
    expect(mine.own).toMatchObject([{ id: employeeId, goesTo: [name] }]);
    expect((await read(who, getMyExpenses)).goesTo).toEqual([{ entityId: E, names: [name] }]);
    const rowOf = async (reader: Principal) =>
      (await read(reader, getLeaveScreen)).toDecide.find((r) => r.id === id);
    expect(await rowOf(lead.who)).toMatchObject({ goesTo: [name], yours: true, canApprove: true });
    // A General Manager keeps the right the role gives, and reads whose it is.
    expect(await rowOf(gm)).toMatchObject({ goesTo: [name], yours: false, canApprove: true });

    // The manager goes away: it moves with the answer, and nobody waits.
    await awayToday(lead);
    const moved = await read(who, getLeaveScreen);
    expect(moved.own[0]?.goesTo).toContain(`Decides general_manager ${TAG}`);
    expect(await rowOf(gm)).toMatchObject({ yours: true });
    // Why it moved is not told to the person who asked.
    expect(JSON.stringify(moved)).not.toMatch(/away|absent/i);
    await press(gm, approveLeave, { id });
    expect(await read(gm, (ctx) => readLeaveRequest(ctx, { id }))).toMatchObject({
      goesTo: [],
      yours: false,
    });
  });

  it('to HR beside the choice of a manager', async () => {
    const pm = await onStaff(await person('project_manager'));
    const lead = await onStaff(await person('sales_team_lead'));
    const engineer = await engineerUnder();
    const leaver = await onStaff(await person('sales_team_lead'));
    await press(hr, deactivateEmployee, { id: leaver.employeeId, leftOn: '2024-01-31' });
    const choices = await read(hr, (ctx) => getHrChoices(ctx, { entityId: E }));
    const of = (s: Staffed) => choices.managers.find((m) => m.id === s.employeeId);
    expect(of(lead)).toMatchObject({ leave: true, claims: true });
    expect(of(pm)).toMatchObject({ leave: false, claims: true });
    expect(of(engineer)).toMatchObject({ leave: false, claims: false });
    expect(of(leaver)).toBeUndefined();
    expect(choices.decidesInPlace).toContain(`Decides general_manager ${TAG}`);
    expect(choices.hrSignIns).toContain(hr.id);
    expect(choices.hrSignIns).not.toContain(lead.who.id);
  });

  it('of nobody else’s record, and by no agent', async () => {
    const lead = await onStaff(await person('sales_team_lead'));
    const { who, employeeId } = await engineerUnder(lead.employeeId);
    const asked = (reader: Principal) =>
      read(
        reader,
        async (ctx) => (await whoDecides(ctx.tx, 'hr.leave.approve', [employeeId])).size,
      );
    expect(await asked(who)).toBe(1);
    expect(await asked(lead.who)).toBe(1);
    expect(await asked(gm)).toBe(1);
    expect(await asked(hr)).toBe(1);
    expect(await asked(await person('field_engineer'))).toBe(0);
    expect(await asked(await person('general_manager', [OTHER]))).toBe(0);
    expect(await asked(principalFor('store_manager', [E]))).toBe(0);
  });
});
