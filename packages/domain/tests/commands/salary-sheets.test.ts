import {
  newId,
  SALARY_SHEET_WARNING_NAMES,
  type Principal,
  type RoleKey,
  type SalarySheetContentDto,
  type SalarySheetDownloadDto,
  type SalarySheetFileDto,
  type SalarySheetLineDto,
  SALARY_SHEET_PAGE_SIZE,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
  withoutIds,
} from '@shakti/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { failureOf, runCommand } from '../../src/command/run-command';
import { createEmployee } from '../../src/commands/hr/employees';
import {
  downloadSalarySheet,
  issueSalarySheet,
  recordSalarySheetFile,
  reserveSalarySheetFile,
} from '../../src/commands/hr/salary-sheets';
import { withdrawLeave } from '../../src/commands/hr/leave';
import { attendancePerson } from '../../src/hr/attendance-load';
import { isoWeekday, spanDays } from '../../src/hr/leave-days';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { attendanceMonthTotals } from '../../src/queries/hr/attendance';
import { getLeaveWithdrawal } from '../../src/queries/hr/hr';
import {
  checkSalarySheetMonth,
  listSalarySheets,
  listSalarySheetVersions,
  readSalarySheet,
  readSalarySheetContent,
  readSalarySheetStaff,
} from '../../src/queries/hr/salary-sheets';
import { storeHolding } from '../fixtures/stored-bytes';
import { readBefore, toldOf } from '../as-read-press';

beforeEach(({ onTestFailed }) => {
  onTestFailed(() => {
    console.error(`the salary sheets of this run are in ${String(YEAR)}`);
  });
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

// HR4 the monthly sheet for the CA on real Postgres (docs/03-roadmap-appendix/phase5.md §9.1, §13,
// PRD HR-04): each employee once, each claim and each incentive movement once across months,
// versions and two makers at once, the days equal to HR2's, and nothing private on the trail. The
// people, shift, check-ins, incentives and runs are this file's own, in company 3 (company 4 for a
// person on two companies' staff; company 1 is the wrong one), in a year of 1946 to 1988 (India's
// time was +05:30 throughout) in which neither has a sheet, reimbursement run or incentive yet; they
// are removed at the end, and those of a stopped run in the set-up. Every amount is a synthetic
// test value.

const E = 3;
const SECOND = 4;
const OTHER = 1;
const SHA = 'b'.repeat(64);
/** The years this file works in, and this run's own among them. */
const YEARS = { from: 1946, to: 1988 };
let YEAR: number;
const month = (m: number) => `${String(YEAR)}-${String(m).padStart(2, '0')}`;
const dayOf = (m: number, d: number) => `${month(m)}-${String(d).padStart(2, '0')}`;
const daysIn = (m: number) => new Date(Date.UTC(YEAR, m, 0)).getUTCDate();
const midMonth = (m: number) => `${dayOf(m, 15)}T12:00:00+05:30`;

let hr: Principal;
let accounts: Principal;
let exec: Principal;
let lead: Principal;
let otherHr: Principal;
let shift: string;
let paidType: string;
let unpaidType: string;
const ruleId = newId();

interface Staff {
  employeeId: string;
  userId: string;
}

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox, fileStore: storeHolding(input) }, input),
  ) as Promise<T>;
}

async function failure(principal: Principal, command: AnyCommand, input: unknown) {
  const error: unknown = await run(principal, command, input).then(
    () => undefined,
    (e: unknown) => e,
  );
  const e = error as { code?: string; details?: { reason?: unknown } } | undefined;
  return { code: e?.code, reason: e?.details?.reason, stage: failureOf(error)?.stage };
}

/** A holder of `role` in company 3 (and 4), on no staff list. */
async function holder(role: RoleKey, name: string, entityIds = [E, SECOND]): Promise<Principal> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: role })),
    { name },
  );
  return createTestPrincipal(role, entityIds, { id: user.id });
}

/** A person on company `entity`'s staff with a sign-in, a phone, and the day shift unless none. */
async function staff(
  name: string,
  joinedOn: string,
  options: { leftOn?: string; entity?: number; userId?: string; noShift?: boolean } = {},
): Promise<Staff> {
  const entity = options.entity ?? E;
  const userId =
    options.userId ??
    (await createTestUser([{ entityId: entity, roleKey: 'tele_caller_lc' }], { name })).id;
  const employeeId = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into employees (id, entity_id, user_id, name, phone, office, shift_id, joined_on,
                                    left_on, active, created_by)
             values (${employeeId}, ${entity}, ${userId}, ${name}, '+919811112222', 'Bikaner',
                     ${options.noShift === true || entity !== E ? null : shift}, ${joinedOn},
                     ${options.leftOn ?? null}, ${options.leftOn === undefined}, ${userId})`,
  );
  return { employeeId, userId };
}

/** A check-in of `who` at an IST instant, as the migrator; for review when asked. */
async function checkIn(who: Staff, at: string, type: string, needsReview = false): Promise<void> {
  const [event, selfie] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${selfie}, ${E}, 'attendance_selfie', 'test', ${`hr4/${selfie}`},
                       'photo.jpg', 'image/jpeg', 1, ${SHA}, 'ready', ${who.userId})`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                 lng, accuracy_m, distance_m, within_geofence, needs_review, selfie_file_id,
                 created_by)
               values (${event}, ${E}, ${who.employeeId}, ${type}, ${`${at}+05:30`}, 28.0229,
                       73.3119, 10, ${needsReview ? 900 : 5}, ${!needsReview}, ${needsReview},
                       ${selfie}, ${who.userId})`;
    }),
  );
}

const worked = async (who: Staff, date: string, from: string, to: string) => {
  await checkIn(who, `${date}T${from}:00`, 'office_in');
  await checkIn(who, `${date}T${to}:00`, 'office_out');
};

/**
 * Removes this file's rows, as the table owner with the append-only triggers set aside: its people
 * of companies 3 and 4 (named `hr4 …`, joined in its years) with their days and claims, and the
 * sheets, runs, incentives, rules, holidays, shifts and leave types its people of the office (named
 * `hr4 …` too) made, those that have a date in its years. The accounts stay. A rule left behind
 * would owe company 3's months to HR3's suites: its daily close owes each month from a company's
 * earliest rule.
 */
async function removeRows(): Promise<void> {
  const companies = [E, SECOND];
  const [first, last] = [`${String(YEARS.from)}-01-01`, `${String(YEARS.to)}-12-31`];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const makers = tx`select id from users
        where name in ('hr4 hr admin', 'hr4 accounts', 'hr4 executive')`;
      const sheets = tx`select id from salary_sheets where entity_id = any(${companies})
                           and month_end between ${first} and ${last} and created_by in (${makers})`;
      await tx`delete from files where purpose = 'salary_sheet' and id in (${sheets})`;
      await tx`delete from salary_sheet_runs where sheet_id in (${sheets})`;
      await tx`delete from salary_sheet_lines where sheet_id in (${sheets})`;
      await tx`delete from salary_sheets where id in (${sheets})`;
      const people = tx`select id from employees where entity_id = any(${companies})
                           and name like 'hr4 %' and joined_on between ${first} and ${last}`;
      const events = tx`select selfie_file_id from attendance_events where employee_id in (${people})`;
      await tx`delete from files where purpose = 'attendance_selfie' and id in (${events})`;
      await tx`delete from attendance_events where employee_id in (${people})`;
      await tx`delete from leave_requests where employee_id in (${people})`;
      await tx`delete from regularisations where employee_id in (${people})`;
      await tx`delete from expense_claims where employee_id in (${people})`;
      await tx`delete from expense_reimbursements where entity_id = ${E}
                 and month_end between ${first} and ${last} and created_by in (${makers})`;
      await tx`delete from incentive_accruals where entity_id = ${E} and created_by in (${makers})
                 and (created_at at time zone 'Asia/Kolkata')::date between ${first} and ${last}`;
      await tx`delete from incentive_rules where entity_id = ${E} and published_by in (${makers})
                 and effective_from between ${first} and ${last}`;
      await tx`delete from holidays where entity_id = ${E} and created_by in (${makers})
                 and on_date between ${first} and ${last}`;
      await tx`delete from employees where id in (${people})`;
      await tx`delete from shifts where entity_id = ${E} and created_by in (${makers})`;
      await tx`delete from leave_types where entity_id = ${E} and created_by in (${makers})`;
    }),
  );
}

/** One of this file's years in which companies 3 and 4 have no sheet, run or incentive. */
async function freeYear(): Promise<number> {
  const companies = [E, SECOND];
  const free = await asMigrator(
    (m) => m<{ year: number }[]>`
      select y as year from generate_series(${YEARS.from}::int, ${YEARS.to}::int) y
       where not exists (select 1 from salary_sheets s
                          where s.entity_id = any(${companies}) and extract(year from s.month_end) = y)
         and not exists (select 1 from expense_reimbursements r
                          where r.entity_id = any(${companies}) and extract(year from r.month_end) = y)
         and not exists (select 1 from incentive_accruals a
                          where a.entity_id = any(${companies})
                            and extract(year from a.created_at at time zone 'Asia/Kolkata') = y)`,
  );
  const picked = free[Math.floor(Math.random() * free.length)];
  if (picked === undefined) {
    throw new Error(
      `companies ${companies.join(' and ')} have a sheet, a run or an incentive in every year of ` +
        `${String(YEARS.from)} to ${String(YEARS.to)}: this suite needs a fresh database`,
    );
  }
  return picked.year;
}

/**
 * An earned accrual of `amount` for the month `accruedIn` (a person's month under the rule is one
 * accrual), released at `releasedAt` and withdrawn at `withdrawnAt`.
 */
async function incentive(
  userId: string,
  amount: string,
  releasedAt: string,
  withdrawnAt?: string,
  accruedIn = 1,
): Promise<void> {
  const accrual = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                 month, metric, measure, amount, created_by, created_at)
        values (${accrual}, ${E}, 0, 'accrue', 'accrued', 'earned', ${userId}, ${ruleId},
                ${`${month(accruedIn)}-01`}, 'calls', 10, ${amount}, ${hr.id}, ${`${dayOf(1, 31)}T12:00:00+05:30`})`;
      await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id, rule_id,
                 amount, created_by, created_at)
        values (${newId()}, ${E}, ${accrual}, 1, 'release', 'released', ${userId}, ${ruleId},
                ${amount}, ${hr.id}, ${releasedAt})`;
      if (withdrawnAt !== undefined) {
        await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id, rule_id,
                   amount, created_by, created_at)
          values (${newId()}, ${E}, ${accrual}, 2, 'withdraw', 'withdrawn', ${userId}, ${ruleId},
                  ${amount}, ${hr.id}, ${withdrawnAt})`;
      }
    }),
  );
}

/**
 * A referral partner's released commission in company 3, written as the table owner with the
 * foreign keys set aside (the partner and the order are not this file's concern): a payee that is
 * not staff, which no sheet carries.
 */
async function partnerRelease(amount: string, releasedAt: string): Promise<string> {
  const [accrual, partner, commission, order] = [newId(), newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, partner_id,
                 commission_accrual_id, month, sales_order_id, amount, created_by, created_at)
        values (${accrual}, ${E}, 0, 'accrue', 'accrued', 'earned', ${partner}, ${commission},
                ${`${month(1)}-01`}, ${order}, ${amount}, ${hr.id}, ${`${dayOf(1, 31)}T12:00:00+05:30`})`;
      await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, partner_id,
                 commission_accrual_id, sales_order_id, amount, created_by, created_at)
        values (${newId()}, ${E}, ${accrual}, 1, 'release', 'released', ${partner}, ${commission},
                ${order}, ${amount}, ${hr.id}, ${releasedAt})`;
    }),
  );
  return accrual;
}

/** A reimbursement run of month `m` paying one claim of each `[person, total]`. */
async function reimbursed(
  m: number,
  claims: [Staff, string][],
): Promise<{ run: string; claims: string[] }> {
  const run = newId();
  const ids = claims.map(() => newId());
  const total = claims.reduce((s, [, t]) => s + Math.round(Number(t) * 100), 0) / 100;
  await asMigrator((tx) =>
    tx.begin(async (t) => {
      await t`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total, created_by)
        values (${run}, ${E}, ${dayOf(m, daysIn(m))}, ${claims.length}, ${total.toFixed(2)}, ${hr.id})`;
      for (const [i, [who, amount]] of claims.entries()) {
        await t`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                   manager_approved_by, manager_approved_at, approved_by, approved_at, reimbursed_at,
                   reimbursement_id, created_by)
          values (${ids[i] ?? ''}, ${E}, ${who.employeeId}, 'reimbursed', ${amount},
                  ${`${dayOf(m, 2)}T10:00:00+05:30`}, ${hr.id}, ${`${dayOf(m, 3)}T10:00:00+05:30`},
                  ${hr.id}, ${`${dayOf(m, 4)}T10:00:00+05:30`}, now(), ${run}, ${who.userId})`;
      }
    }),
  );
  return { run, claims: ids };
}

/** What the page of a month's check showed, as the press sends it back. */
const shown = (who: Principal, m: number, entityId = E): Promise<{ figures: string }> =>
  asPrincipal(who, async (ctx) => {
    const { figures } = await checkSalarySheetMonth(ctx, { entityId, month: month(m) });
    return { figures };
  });

/** For a press refused before its month is read. */
const UNREAD = { figures: 'x'.repeat(43) };

const issue = async (
  who: Principal,
  m: number,
  seenVersion: number,
  reason?: string,
  entityId = E,
): Promise<SalarySheetContentDto> =>
  run<SalarySheetContentDto>(who, issueSalarySheet, {
    entityId,
    month: month(m),
    seenVersion,
    seen: await shown(who, m, entityId),
    ...(reason === undefined ? {} : { reason }),
  });

const lineOf = (content: SalarySheetContentDto, who: Staff): SalarySheetLineDto | undefined =>
  content.lines.find((l) => l.employeeId === who.employeeId);

beforeAll(async () => {
  await removeRows();
  YEAR = await freeYear();
  hr = await holder('hr_admin', 'hr4 hr admin');
  accounts = await holder('accounts', 'hr4 accounts');
  exec = await holder('executive', 'hr4 executive');
  lead = await holder('sales_team_lead', 'hr4 lead');
  otherHr = await holder('hr_admin', 'hr4 other hr', [OTHER]);
  [shift, paidType, unpaidType] = [newId(), newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                   weekly_off_days, created_by)
               values (${shift}, ${E}, ${`hr4 day ${shift.slice(-6)}`}, '09:30', '18:00', 30, 10,
                       '{7}', ${hr.id})`;
      await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid, created_by) values
        (${paidType}, ${E}, ${`hr4 paid ${paidType.slice(-6)}`}, 12, false, true, ${hr.id}),
        (${unpaidType}, ${E}, ${`hr4 unpaid ${unpaidType.slice(-6)}`}, 12, false, false, ${hr.id})`;
      await tx`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                 release_on, published_by)
        select ${ruleId}, ${E}, 'tele_caller_lc', 'calls', coalesce(max(version), 0) + 1,
               ${`${month(1)}-01`}, 'flat', 'month_confirmed', ${hr.id}
          from incentive_rules where entity_id = ${E} and role_key = 'tele_caller_lc'
           and metric = 'calls'`;
    }),
  );
});

describe('hr.salary_sheet.issue: who may make a sheet', () => {
  it('is refused at the guard without hr.export, and for an agent', async () => {
    for (const p of [
      lead,
      principalFor('agent:orchestrator', [E]),
      principalFor('general_manager', [E]),
    ]) {
      expect(
        await failure(p, issueSalarySheet, {
          entityId: E,
          month: month(1),
          seenVersion: 0,
          seen: UNREAD,
        }),
      ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    }
  });

  it('is refused for a company outside the request', async () => {
    expect(
      await failure(otherHr, issueSalarySheet, {
        entityId: E,
        month: month(1),
        seenVersion: 0,
        seen: UNREAD,
      }),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('refuses a month not over in India, and a later version without its reason', async () => {
    const running = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
    expect(
      await failure(hr, issueSalarySheet, {
        entityId: E,
        month: running,
        seenVersion: 0,
        seen: UNREAD,
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'salary_sheet_month_open' });
    expect(
      await failure(hr, issueSalarySheet, {
        entityId: E,
        month: month(1),
        seenVersion: 1,
        seen: UNREAD,
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'salary_sheet_reason_needed' });
  });

  it("waits for the last day's HR2 windows: refused on the 1st of the next month, open on the 2nd", async () => {
    const onThe1st = new Date(`${dayOf(2, 1)}T23:00:00+05:30`);
    const onThe2nd = new Date(`${dayOf(2, 2)}T00:00:00+05:30`);
    const seen = await shown(hr, 1);
    const issueAt = (now: Date) =>
      asPrincipal(hr, (context) =>
        runCommand(
          issueSalarySheet,
          { context, audit, outbox, now },
          { entityId: E, month: month(1), seenVersion: 0, seen },
        ),
      ).then(
        () => undefined,
        (e: unknown) => (e as { details?: { reason?: unknown } }).details?.reason,
      );
    expect(await issueAt(onThe1st)).toBe('salary_sheet_month_open');
    const checkAt = (now: Date) =>
      asPrincipal(hr, (ctx) => checkSalarySheetMonth(ctx, { entityId: E, month: month(1) }, now));
    expect((await checkAt(onThe1st)).monthOver).toBe(false);
    expect((await checkAt(onThe2nd)).monthOver).toBe(true);
  });
});

describe('each employee once (PRD HR-04)', () => {
  const M = 3;
  let stays: Staff;
  let joins: Staff;
  let leaves: Staff;
  let paidAfterLeaving: Staff;
  let joinsLater: Staff;
  let goneBefore: Staff;
  let twin: Staff;
  let twinThere: Staff;

  beforeAll(async () => {
    stays = await staff('hr4 stays', dayOf(1, 1));
    joins = await staff('hr4 joins', dayOf(M, 16));
    leaves = await staff('hr4 leaves', dayOf(1, 1), { leftOn: dayOf(M, 10) });
    paidAfterLeaving = await staff('hr4 paid after leaving', dayOf(1, 1), {
      leftOn: dayOf(M - 1, 20),
    });
    joinsLater = await staff('hr4 joins later', dayOf(M + 1, 1));
    goneBefore = await staff('hr4 gone before', dayOf(1, 1), { leftOn: dayOf(M - 1, 5) });
    twin = await staff('hr4 twin', dayOf(1, 1), { noShift: true });
    twinThere = await staff('hr4 twin', dayOf(1, 1), { entity: SECOND, userId: twin.userId });
    await incentive(paidAfterLeaving.userId, '400.00', midMonth(M));
  });

  it("names each of the company's people once: those employed in the month and those paid in it", async () => {
    const sheet = await issue(hr, M, 0);
    const ids = sheet.lines.map((l) => l.employeeId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(sheet.sheet.peopleCount).toBe(ids.length);
    for (const who of [stays, joins, leaves, paidAfterLeaving, twin]) {
      expect(ids.filter((id) => id === who.employeeId)).toHaveLength(1);
    }
    for (const who of [joinsLater, goneBefore, twinThere])
      expect(ids).not.toContain(who.employeeId);
    expect(lineOf(sheet, joins)).toMatchObject({
      joinedOn: dayOf(M, 16),
      leftOn: null,
      employed: true,
    });
    expect(lineOf(sheet, leaves)).toMatchObject({
      joinedOn: null,
      leftOn: dayOf(M, 10),
      employed: true,
    });
    expect(lineOf(sheet, paidAfterLeaving)).toMatchObject({
      employed: false,
      daysPresent: null,
      scheduledDays: null,
      incentiveAmount: '400.00',
    });
    expect(lineOf(sheet, twin)).toMatchObject({ hasShift: false, office: 'Bikaner' });
    // Joined on the 16th: only the days from then count.
    expect(lineOf(sheet, joins)?.absentDays).toBe(lineOf(sheet, joins)?.scheduledDays);
    // The lines are by name, then id.
    const names = sheet.lines.map((l) => l.name.toLowerCase());
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it("names the same person once on each company's sheet", async () => {
    const there = await issue(hr, M, 0, undefined, SECOND);
    const ids = there.lines.map((l) => l.employeeId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(twinThere.employeeId);
    for (const who of [stays, twin, paidAfterLeaving]) expect(ids).not.toContain(who.employeeId);
  });

  it('is audited with the month, the version and the counts, never an amount or a name', async () => {
    const [sheet] = (await asMigrator(
      (m) => m<{ id: string }[]>`select id from salary_sheets where entity_id = ${E}
                                   and month_end = ${dayOf(M, daysIn(M))} and version = 1`,
    )) as { id: string }[];
    const rows = await asMigrator(
      (m) => m<{ command: string; after_json: Record<string, unknown>; input_json: unknown }[]>`
        select command, after_json, input_json from audit_logs where aggregate_id = ${sheet?.id ?? ''}`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.command).toBe('hr.salary_sheet.issue');
    expect(Object.keys(rows[0]?.after_json ?? {}).sort()).toEqual(
      ['claimCount', 'monthEnd', 'peopleCount', 'runCount', 'sheetReason', 'version'].sort(),
    );
    const text = withoutIds(rows);
    expect(text).not.toContain('400');
    expect(text).not.toContain('hr4 paid after leaving');
    expect(text).not.toContain('9811112222');
  });
});

describe('who the check’s warnings are about', () => {
  const M = 11;

  it('names the people each count is of, in the pass that works the sheet out', async () => {
    const unsure = await staff('hr4 undecided', dayOf(M, 1), { leftOn: dayOf(M, 27) });
    const shiftless = await staff('hr4 shiftless', dayOf(M, 1), {
      leftOn: dayOf(M, 27),
      noShift: true,
    });
    const gone = await staff('hr4 gone before', dayOf(1, 1), { leftOn: dayOf(M - 1, 5) });
    const weekday = [6, 7, 8].map((d) => dayOf(M, d)).find((d) => isoWeekday(d) !== 7) ?? '';
    await checkIn(unsure, `${weekday}T09:30:00`, 'office_in', true);
    await asMigrator(async (m) => {
      for (const d of [9, 10]) {
        await m`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                             requested_by)
                values (${newId()}, ${E}, ${shiftless.employeeId}, ${dayOf(M, d)},
                        ${`${dayOf(M, d)}T09:30:00+05:30`}, 'hr4 forgot', ${shiftless.userId})`;
      }
    });
    const { warnings, lines } = await asPrincipal(accounts, (ctx) =>
      checkSalarySheetMonth(ctx, { entityId: E, month: month(M) }),
    );
    const ids = (people: { employeeId: string }[]) => people.map((p) => p.employeeId);
    expect(warnings.undecided).toContainEqual({
      employeeId: unsure.employeeId,
      name: 'hr4 undecided',
      counted: false,
      forOthers: false,
    });
    expect(ids(warnings.noShift)).toContain(shiftless.employeeId);
    // Two requests of one person: counted twice, named once.
    expect(ids(warnings.waiting).filter((id) => id === shiftless.employeeId)).toHaveLength(1);
    expect(warnings.waitingRegularisations).toBeGreaterThanOrEqual(2);
    for (const people of [warnings.undecided, warnings.noShift, warnings.waiting]) {
      expect(ids(people)).not.toContain(gone.employeeId);
      for (const p of people) {
        expect(['counted', 'employeeId', 'forOthers', 'name']).toEqual(
          expect.arrayContaining(Object.keys(p)),
        );
      }
    }
    // Each list is of the people its count counts, up to the most named.
    const most = (n: number) => Math.min(n, SALARY_SHEET_WARNING_NAMES);
    expect(warnings.undecided).toHaveLength(most(warnings.undecidedPeople));
    expect(warnings.noShift).toHaveLength(most(warnings.noShiftPeople));
    expect(lines.find((l) => l.employeeId === unsure.employeeId)?.undecidedDays).toBe(1);
  });
});

describe('what may still change the sheet is all said (a check before it is made)', () => {
  const M = 11;
  /** The nth day of the month from the 9th that is (or is not) a Sunday, the shift's day off. */
  let [sunday, aDay, leaveDay, holiday, asked] = ['', '', '', '', ''];
  const holidayId = newId();

  const here = (name: string) => staff(`hr4 ${name}`, dayOf(M, 1), { leftOn: dayOf(M, 27) });
  const leaveOf = (
    who: Staff,
    date: string,
    state: 'approved' | 'requested',
    type = paidType,
    askedBy = who.userId,
  ) =>
    asMigrator(
      (m) => m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                 to_date, days, state, note, requested_by, decided_by, decided_at)
               values (${newId()}, ${E}, ${who.employeeId}, ${type}, ${date}, ${date}, 1, ${state},
                       'hr4 private words', ${askedBy}, ${state === 'approved' ? hr.id : null},
                       ${state === 'approved' ? `${date}T06:00:00Z` : null})`,
    );
  const checkOf = (who: Principal) =>
    asPrincipal(who, (ctx) => checkSalarySheetMonth(ctx, { entityId: E, month: month(M) }));
  const undecidedOf = async (who: Staff) =>
    (await checkOf(accounts)).warnings.undecided.find((p) => p.employeeId === who.employeeId);

  beforeAll(async () => {
    // The year is chosen in the file's own set-up, so no day is known before it.
    const days = Array.from({ length: 14 }, (_, i) => dayOf(M, 9 + i));
    sunday = days.find((d) => isoWeekday(d) === 7) ?? '';
    [aDay = '', leaveDay = '', holiday = '', asked = ''] = days.filter((d) => isoWeekday(d) !== 7);
    await asMigrator(
      (m) => m`insert into holidays (id, entity_id, on_date, name, created_by)
               values (${holidayId}, ${E}, ${holiday}, 'hr4 holiday', ${hr.id})`,
    );
  });
  afterAll(async () => {
    await asMigrator((m) => m`delete from holidays where id = ${holidayId}`);
  });

  it('a check-out that waits after a check-in that counts', async () => {
    const who = await here('late out');
    await checkIn(who, `${aDay}T09:30:00`, 'office_in');
    await checkIn(who, `${aDay}T18:00:00`, 'office_out', true);
    expect(await undecidedOf(who)).toMatchObject({ counted: true });
  });

  it('a check-in on a Sunday', async () => {
    const who = await here('sunday in');
    await checkIn(who, `${sunday}T09:30:00`, 'office_in', true);
    expect(await undecidedOf(who)).toMatchObject({ counted: true });
  });

  it('a check-in on a holiday', async () => {
    const who = await here('holiday in');
    await checkIn(who, `${holiday}T09:30:00`, 'office_in', true);
    expect(await undecidedOf(who)).toMatchObject({ counted: true });
  });

  it('a check-in on a day of leave', async () => {
    const who = await here('leave in');
    await leaveOf(who, leaveDay, 'approved');
    await checkIn(who, `${leaveDay}T09:30:00`, 'office_in', true);
    expect(await undecidedOf(who)).toMatchObject({ counted: true });
  });

  it('a correction, once for each person and with how many people asked', async () => {
    const who = await here('correction asker');
    const before = (await checkOf(accounts)).warnings.waitingPeople;
    await asMigrator(async (m) => {
      for (const d of [aDay, leaveDay]) {
        await m`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                             requested_by)
                values (${newId()}, ${E}, ${who.employeeId}, ${d}, ${`${d}T09:30:00+05:30`},
                        'hr4 forgot', ${who.userId})`;
      }
    });
    const { warnings } = await checkOf(accounts);
    expect(warnings.waitingPeople).toBe(before + 1);
    expect(warnings.waiting.filter((p) => p.employeeId === who.employeeId)).toHaveLength(1);
  });

  it('leave asked for, without its days, its kind or its reason', async () => {
    const who = await here('leave asker');
    const next = await here('leave asker next month');
    await leaveOf(who, asked, 'requested');
    await leaveOf(next, dayOf(M + 1, 3), 'requested', unpaidType);
    for (const reader of [accounts, hr, exec]) {
      const check = await checkOf(reader);
      expect(check.warnings.leaveAsked).toContainEqual({
        employeeId: who.employeeId,
        name: 'hr4 leave asker',
        forOthers: false,
      });
      expect(check.warnings.leaveAskedPeople).toBe(check.warnings.leaveAsked.length);
      expect(check.warnings.leaveAsked.map((p) => p.employeeId)).not.toContain(next.employeeId);
      expect(JSON.stringify(check)).not.toContain('hr4 private words');
      expect(JSON.stringify(check.warnings)).not.toContain(asked);
    }
  });

  it('nothing of a day somebody was not on the staff', async () => {
    const who = await staff('hr4 joins mid month', dayOf(M, 20), { leftOn: dayOf(M, 27) });
    await checkIn(who, `${aDay}T09:30:00`, 'office_in', true);
    expect(await undecidedOf(who)).toBeUndefined();
  });

  it('says which of them the reader may not decide: their own, and what they asked for in a name', async () => {
    const mine = await staff('hr4 hr herself', dayOf(M, 1), {
      leftOn: dayOf(M, 27),
      userId: hr.id,
    });
    const other = await here('asked for by hr');
    await checkIn(mine, `${aDay}T09:30:00`, 'office_in', true);
    await leaveOf(mine, asked, 'requested');
    await asMigrator(
      (
        m,
      ) => m`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                            requested_by)
               values (${newId()}, ${E}, ${other.employeeId}, ${aDay}, ${`${aDay}T09:30:00+05:30`},
                       'hr4 forgot', ${hr.id})`,
    );
    // Leave in the person's name, and leave of somebody who asked for a day of their own too.
    await leaveOf(other, asked, 'requested', paidType, hr.id);
    const both = await here('asked for by both');
    await leaveOf(both, asked, 'requested', paidType, hr.id);
    await leaveOf(both, aDay, 'requested');
    const by = async (reader: Principal) => {
      const { undecided, waiting, leaveAsked } = (await checkOf(reader)).warnings;
      const of = (list: { employeeId: string; forOthers: boolean }[], who: Staff) =>
        list.find((p) => p.employeeId === who.employeeId)?.forOthers;
      return [
        of(undecided, mine),
        of(leaveAsked, mine),
        of(waiting, other),
        of(leaveAsked, other),
        of(leaveAsked, both),
      ];
    };
    expect(await by(hr)).toEqual([true, true, true, true, false]);
    expect(await by(exec)).toEqual([false, false, false, false, false]);
    // Accounts reads no leave: nothing is theirs to decide, and nothing is said to be.
    expect(await by(accounts)).toEqual([false, false, false, false, false]);
  });
});

describe('the people of a month, to put beside another company’s', () => {
  const M = 9;

  it('gives the first and the last day of the month each is on the staff', async () => {
    const [whole, joined, left, gone, later] = [
      await staff('hr4 whole month', dayOf(1, 1)),
      await staff('hr4 joined on', dayOf(M, 16)),
      await staff('hr4 left on', dayOf(1, 1), { leftOn: dayOf(M, 15) }),
      await staff('hr4 left before', dayOf(1, 1), { leftOn: dayOf(M - 1, daysIn(M - 1)) }),
      await staff('hr4 joins after', dayOf(M + 1, 1)),
    ];
    const { people } = await asPrincipal(accounts, (ctx) =>
      readSalarySheetStaff(ctx, { entityId: E, month: month(M) }),
    );
    const daysOf = (who: Staff) => {
      const one = people.find((p) => p.employeeId === who.employeeId);
      return one && [one.from, one.to];
    };
    const last = dayOf(M, daysIn(M));
    expect(daysOf(whole)).toEqual([dayOf(M, 1), last]);
    expect(daysOf(joined)).toEqual([dayOf(M, 16), last]);
    expect(daysOf(left)).toEqual([dayOf(M, 1), dayOf(M, 15)]);
    expect([daysOf(gone), daysOf(later)]).toEqual([undefined, undefined]);
  });
});

describe('what the check adds up and says beside a line', () => {
  it('gives the whole month’s sums, and names the other month a claim was paid with', async () => {
    const M = 11;
    const who = await staff('hr4 paid late', dayOf(M, 1), { leftOn: dayOf(M, 27) });
    await reimbursed(M - 1, [[who, '120.00']]);
    await reimbursed(M, [[who, '30.00']]);
    const read = () =>
      asPrincipal(accounts, (ctx) => checkSalarySheetMonth(ctx, { entityId: E, month: month(M) }));
    const check = await read();
    const line = check.lines.find((l) => l.employeeId === who.employeeId);
    expect(line).toMatchObject({
      claimCount: 2,
      reimbursedAmount: '150.00',
      claimMonths: [month(M - 1)],
    });
    await incentive(who.userId, '70.00', midMonth(M));
    const after = await read();
    expect(Number(after.totals.incentives) - Number(check.totals.incentives)).toBeCloseTo(70, 2);
    expect(Number(after.totals.claims)).toBeGreaterThanOrEqual(150);
  });
});

describe('a payee not on the staff list', () => {
  const M = 4;

  it('refuses the sheet, and the check names them until HR adds them', async () => {
    const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }], {
      name: 'hr4 not on staff',
    });
    await incentive(user.id, '90.00', midMonth(M));
    expect(
      await failure(hr, issueSalarySheet, {
        entityId: E,
        month: month(M),
        seenVersion: 0,
        seen: await shown(hr, M),
      }),
    ).toMatchObject({ code: 'validation_failed', reason: 'salary_sheet_payee_not_on_staff' });
    const check = await asPrincipal(accounts, (ctx) =>
      checkSalarySheetMonth(ctx, { entityId: E, month: month(M) }),
    );
    expect(check.warnings.payeesNotOnStaff).toEqual([
      { userId: user.id, name: 'hr4 not on staff', employeeId: null },
    ]);
    // Somebody of that name is on the list, with no sign-in linked: theirs is the record to open.
    const unlinked = newId();
    await asMigrator(
      (m) => m`insert into employees (id, entity_id, name, joined_on, created_by)
               values (${unlinked}, ${E}, 'HR4  not on staff', ${dayOf(1, 1)}, ${hr.id})`,
    );
    const again = () =>
      asPrincipal(accounts, (ctx) => checkSalarySheetMonth(ctx, { entityId: E, month: month(M) }));
    expect((await again()).warnings.payeesNotOnStaff[0]).toMatchObject({ employeeId: unlinked });
    // A last day still to come leaves them on the staff; one gone by does not.
    const lastDay = (day: string) =>
      asMigrator(
        (m) => m`update employees set left_on = ${day}, active = false where id = ${unlinked}`,
      );
    await lastDay(istCalendarDate(new Date(Date.now() + 30 * 86_400_000)));
    expect((await again()).warnings.payeesNotOnStaff[0]).toMatchObject({ employeeId: unlinked });
    await lastDay(dayOf(M, 2));
    expect((await again()).warnings.payeesNotOnStaff[0]).toMatchObject({ employeeId: null });
    await asMigrator(
      (m) => m`update employees set left_on = null, active = true where id = ${unlinked}`,
    );
    // Two of that name: nobody can say whose it is.
    const second = newId();
    await asMigrator(
      (m) => m`insert into employees (id, entity_id, name, joined_on, created_by)
               values (${second}, ${E}, 'hr4 not on staff', ${dayOf(1, 1)}, ${hr.id})`,
    );
    expect((await again()).warnings.payeesNotOnStaff[0]).toMatchObject({ employeeId: null });
    await asMigrator((m) => m`delete from employees where id in (${unlinked}, ${second})`);
    // Joined before the month and left before it: paid in it, so on the sheet with no days.
    const added = await staff('hr4 not on staff', dayOf(1, 1), {
      userId: user.id,
      leftOn: dayOf(1, 31),
    });
    const sheet = await issue(accounts, M, 0);
    expect(lineOf(sheet, added)).toMatchObject({ employed: false, incentiveAmount: '90.00' });
  });
});

describe('each incentive once', () => {
  const [M, NEXT] = [6, 7];
  let earner: Staff;
  let partnerAccrual: string | undefined;

  beforeAll(async () => {
    earner = await staff('hr4 earner', dayOf(1, 1));
    await incentive(earner.userId, '1500.00', midMonth(M), midMonth(NEXT));
    await incentive(earner.userId, '250.00', midMonth(M), undefined, 2);
    partnerAccrual = await partnerRelease('999.00', midMonth(M));
  });

  afterAll(async () => {
    const id = partnerAccrual;
    if (id === undefined) return;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from incentive_accruals where id = ${id} or accrual_id = ${id}`;
      }),
    );
  });

  it('counts a release in its month and its withdrawal as a minus in the month it happens', async () => {
    const first = await issue(hr, M, 0);
    expect(lineOf(first, earner)?.incentiveAmount).toBe('1750.00');
    const next = await issue(hr, NEXT, 0);
    expect(lineOf(next, earner)?.incentiveAmount).toBe('-1500.00');
  });

  it('gives every version of a month the same figure, and carries no partner', async () => {
    const second = await issue(exec, M, 1, 'A check-in reviewed late');
    expect(second.sheet).toMatchObject({ version: 2, reason: 'A check-in reviewed late' });
    expect(lineOf(second, earner)?.incentiveAmount).toBe('1750.00');
    const total = second.lines.reduce((s, l) => s + Math.round(Number(l.incentiveAmount) * 100), 0);
    // Only this file's staff were paid in the month; the partner's 999.00 is on no line.
    expect(total).toBe(175_000);
    // An amount, not any 999 (an id may hold one).
    expect(JSON.stringify(second)).not.toContain('999.00');
  });
});

describe('each claim once', () => {
  const [M, LATER, NEXT] = [8, 7, 9];
  let claimant: Staff;
  let first: { run: string; claims: string[] };
  let late: { run: string; claims: string[] };
  let next: { run: string; claims: string[] };

  beforeAll(async () => {
    claimant = await staff('hr4 claimant', dayOf(1, 1));
  });

  it("takes a month's runs once: a run made after its month's sheet goes into the next sheet made", async () => {
    first = await reimbursed(M, [
      [claimant, '120.50'],
      [claimant, '30.00'],
    ]);
    const v1 = await issue(accounts, M, 0);
    expect(lineOf(v1, claimant)).toMatchObject({ claimCount: 2, reimbursedAmount: '150.50' });
    expect(v1.claims.map((c) => c.claimId).sort()).toEqual([...first.claims].sort());
    // A run of an earlier month made after the month's sheet, and the next month's own run.
    late = await reimbursed(LATER, [[claimant, '10.00']]);
    next = await reimbursed(NEXT, [[claimant, '5.25']]);
    const following = await issue(hr, NEXT, 0);
    expect(lineOf(following, claimant)).toMatchObject({ claimCount: 2, reimbursedAmount: '15.25' });
    expect(following.claims.map((c) => c.claimId).sort()).toEqual(
      [...late.claims, ...next.claims].sort(),
    );
    expect(following.claims.find((c) => c.claimId === late.claims[0])).toMatchObject({
      runMonth: month(LATER),
      employeeId: claimant.employeeId,
      name: 'hr4 claimant',
      submittedOn: dayOf(LATER, 2),
      approvedOn: dayOf(LATER, 4),
      total: '10.00',
    });
  });

  it("keeps version 1's runs on version 2, and puts no run on two months' sheets", async () => {
    const v2 = await issue(hr, M, 1, 'A claim was missing');
    expect(lineOf(v2, claimant)).toMatchObject({ claimCount: 2, reimbursedAmount: '150.50' });
    expect(v2.claims.map((c) => c.claimId).sort()).toEqual([...first.claims].sort());
    const taken = await asMigrator(
      (m) => m<{ reimbursement_id: string; n: number }[]>`
        select reimbursement_id, count(*)::int as n from salary_sheet_runs
         where reimbursement_id in (${first.run}, ${late.run}, ${next.run})
         group by reimbursement_id`,
    );
    expect(taken).toHaveLength(3);
    for (const row of taken) expect(row.n).toBe(1);
    // Each line's money equals its claims'.
    for (const content of [v2]) {
      for (const line of content.lines) {
        const own = content.claims.filter((c) => c.employeeId === line.employeeId);
        expect(own).toHaveLength(line.claimCount);
        expect(own.reduce((s, c) => s + Math.round(Number(c.total) * 100), 0)).toBe(
          Math.round(Number(line.reimbursedAmount) * 100),
        );
      }
      const ids = content.claims.map((c) => c.claimId);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('gives one version when two people make a month at once', async () => {
    const both = await Promise.allSettled([issue(hr, 10, 0), issue(accounts, 10, 0)]);
    const made = both.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    expect(made).toHaveLength(1);
    const lost = both.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
    expect(lost[0]).toMatchObject({
      code: 'conflict',
      details: { reason: 'salary_sheet_changed' },
    });
    const versions = await asPrincipal(hr, (ctx) =>
      listSalarySheetVersions(ctx, { entityId: E, month: month(10) }),
    );
    expect(versions.versions.map((v) => v.version)).toEqual([1]);
  });

  it('refuses a version made from a stale view of the month', async () => {
    expect(
      await failure(hr, issueSalarySheet, {
        entityId: E,
        month: month(10),
        seenVersion: 0,
        seen: await shown(hr, 10),
      }),
    ).toMatchObject({ code: 'conflict', reason: 'salary_sheet_changed' });
  });
});

describe("the days equal HR2's", () => {
  const M = 5;
  let worker: Staff;
  const working: string[] = [];
  const sundays: string[] = [];

  beforeAll(async () => {
    for (let d = 1; d <= daysIn(M); d += 1) {
      const date = dayOf(M, d);
      (isoWeekday(date) === 7 ? sundays : working).push(date);
    }
    worker = await staff('hr4 worker', dayOf(1, 1));
    const [late, half, long, holiday, paid, unpaid, waiting, corrected] = working as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    await worked(worker, late, '10:00', '18:30');
    await worked(worker, half, '09:30', '12:00');
    await worked(worker, long, '09:30', '19:30');
    await worked(worker, sundays[0] ?? '', '10:00', '13:00');
    await checkIn(worker, `${waiting}T09:35:00`, 'office_in', true);
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into holidays (id, entity_id, on_date, name, created_by)
                 values (${newId()}, ${E}, ${holiday}, ${`hr4 holiday ${worker.employeeId.slice(-6)}`}, ${hr.id})`;
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                   days, state, requested_by, decided_by, decided_at) values
          (${newId()}, ${E}, ${worker.employeeId}, ${paidType}, ${paid}, ${paid}, 1, 'approved',
           ${worker.userId}, ${hr.id}, now()),
          (${newId()}, ${E}, ${worker.employeeId}, ${unpaidType}, ${unpaid}, ${unpaid}, 1, 'approved',
           ${worker.userId}, ${hr.id}, now())`;
        // Put right in two steps, the check-in and then the check-out: the sheet takes both.
        await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, check_out_at,
                   reason, state, requested_by, decided_by, decided_at) values
          (${newId()}, ${E}, ${worker.employeeId}, ${corrected}, ${`${corrected}T09:30:00+05:30`},
           null, 'Forgot to check in', 'approved', ${worker.userId}, ${hr.id},
           now() - interval '1 minute'),
          (${newId()}, ${E}, ${worker.employeeId}, ${corrected}, null,
           ${`${corrected}T18:00:00+05:30`}, 'Forgot to check out', 'approved', ${worker.userId},
           ${hr.id}, now())`;
      }),
    );
  });

  it("gives the sheet HR2's totals for the same person and month, as the HR Admin reads them", async () => {
    const sheet = await issue(hr, M, 0);
    const line = lineOf(sheet, worker);
    const hr2 = await asPrincipal(hr, async ({ tx }) => {
      const facts = await attendancePerson(tx, worker.employeeId);
      if (facts === undefined) throw new Error('the person is not readable');
      return (await attendanceMonthTotals(tx, [facts], month(M))).get(worker.employeeId);
    });
    expect(hr2).toBeDefined();
    expect(line).toMatchObject({
      daysPresent: hr2?.daysPresent,
      lateDays: hr2?.late,
      halfDays: hr2?.halfDays,
      absentDays: hr2?.absent,
      holidays: hr2?.holidays,
      weeklyOffDays: hr2?.weeklyOff,
      undecidedDays: hr2?.waitingReview,
    });
    expect((line?.paidLeaveDays ?? 0) + (line?.unpaidLeaveDays ?? 0)).toBe(hr2?.onLeave);
    expect(line).toMatchObject({
      scheduledDays: working.length - 1,
      daysPresent: 3.5,
      lateDays: 1,
      halfDays: 1,
      absentDays: working.length - 8,
      paidLeaveDays: 1,
      unpaidLeaveDays: 1,
      holidays: 1,
      weeklyOffDays: sundays.length,
      undecidedDays: 1,
      dayOffWorkedDays: 1,
      // An hour and a half past the shift on one day, and three hours worked on a Sunday.
      extraMinutes: 270,
    });
  });

  it('marks the person changed once a correction lands, and version 2 carries it', async () => {
    const before = await asPrincipal(hr, (ctx) =>
      checkSalarySheetMonth(ctx, { entityId: E, month: month(M) }),
    );
    expect(before.currentVersion).toBe(1);
    expect(before.changedCount).toBe(0);
    const absent = working[8] ?? '';
    await asMigrator(
      (
        m,
      ) => m`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, check_out_at,
                 reason, state, requested_by, decided_by, decided_at)
               values (${newId()}, ${E}, ${worker.employeeId}, ${absent}, ${`${absent}T09:30:00+05:30`},
                       ${`${absent}T18:00:00+05:30`}, 'Was at the site', 'approved', ${worker.userId},
                       ${hr.id}, now())`,
    );
    const after = await asPrincipal(hr, (ctx) =>
      checkSalarySheetMonth(ctx, { entityId: E, month: month(M) }),
    );
    expect(after.changedCount).toBe(1);
    // Every page of the check: the person may stand past its first fifty.
    const checked = [...after.lines];
    for (let cursor = after.nextCursor; cursor !== null;) {
      const at: string = cursor;
      const page = await asPrincipal(hr, (ctx) =>
        checkSalarySheetMonth(ctx, { entityId: E, month: month(M), cursor: at }),
      );
      checked.push(...page.lines);
      cursor = page.nextCursor;
    }
    expect(checked.find((l) => l.employeeId === worker.employeeId)).toMatchObject({
      changed: true,
      daysPresent: 4.5,
    });
    const v2 = await issue(hr, M, 1, 'A day corrected after the first sheet');
    expect(lineOf(v2, worker)?.daysPresent).toBe(4.5);
    const v1 = await asPrincipal(hr, (ctx) =>
      listSalarySheetVersions(ctx, { entityId: E, month: month(M) }),
    );
    expect(v1.versions.map((v) => [v.version, v.reason])).toEqual([
      [2, 'A day corrected after the first sheet'],
      [1, null],
    ]);
    // Version 1 is never changed.
    const firstVersion = v1.versions[1];
    const lines: SalarySheetLineDto[] = [];
    let cursor: string | null = null;
    do {
      const page = await asPrincipal(accounts, (ctx) =>
        readSalarySheet(ctx, { entityId: E, sheetId: firstVersion?.id ?? '', cursor }),
      );
      expect(page.lines.length).toBeLessThanOrEqual(50);
      lines.push(...page.lines);
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(lines).toHaveLength(firstVersion?.peopleCount ?? -1);
    expect(lines.find((l) => l.employeeId === worker.employeeId)?.daysPresent).toBe(3.5);
  });

  it('answers no phone, position, selfie or request reason in any DTO', async () => {
    const answers = await asPrincipal(hr, async (ctx) => {
      const checked = await checkSalarySheetMonth(ctx, { entityId: E, month: month(M) });
      const { versions } = await listSalarySheetVersions(ctx, { entityId: E, month: month(M) });
      const contents = await Promise.all(
        versions.map((v) => readSalarySheetContent(ctx, { entityId: E, sheetId: v.id })),
      );
      return { checked, versions, contents };
    });
    expect(answers.contents.length).toBeGreaterThan(0);
    const text = withoutIds(answers);
    for (const secret of [
      '9811112222',
      '28.0229',
      '73.3119',
      'attendance_selfie',
      'photo.jpg',
      'Forgot to check in',
      'Was at the site',
    ])
      expect(text).not.toContain(secret);
  });
});

describe('leave cancelled after the month’s sheet was made', () => {
  // A leave from the last days of M into NEXT; only M's sheet is made.
  const [M, NEXT] = [1, 2];
  let person: Staff;
  let paid: { id: string; first: string; last: string };
  let unpaid: { id: string; first: string; last: string };
  // A day off inside a leave is a day of leave on the sheet (leave comes before a day off), so the
  // days a leave has in M are its calendar days there, whatever weekday the year's dates fall on.
  let paidInM: number;
  let unpaidInM: number;
  const working = (m: number) =>
    Array.from({ length: daysIn(m) }, (_, i) => dayOf(m, i + 1)).filter((d) => isoWeekday(d) !== 7);

  /** Approved leave with its days taken, the working days among them counted by the shift. */
  async function leave(type: string, first: string, last: string, days: number) {
    const id = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                   days, state, requested_by, decided_by, decided_at)
                 values (${id}, ${E}, ${person.employeeId}, ${type}, ${first}, ${last}, ${days},
                   'approved', ${person.userId}, ${exec.id}, now())`;
        await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                   leave_request_id, created_by)
                 values (${newId()}, ${E}, ${person.employeeId}, ${type}, 'use', ${-days}, ${id}, ${exec.id})`;
      }),
    );
    return { id, first, last };
  }

  const check = (m: number) =>
    asPrincipal(hr, (ctx) => checkSalarySheetMonth(ctx, { entityId: E, month: month(m) }));
  const checked = async (m: number) => {
    const answer = await check(m);
    return answer.lines.find((l) => l.employeeId === person.employeeId);
  };

  beforeAll(async () => {
    person = await staff('hr4 changes plans', dayOf(1, 1));
    const [, unpaidFirst, unpaidLast] = working(M) as [string, string, string];
    unpaid = await leave(unpaidType, unpaidFirst, unpaidLast, 2);
    const [lastTwo, inNext] = [working(M).slice(-2), working(NEXT).slice(0, 2)];
    paid = await leave(paidType, lastTwo[0] ?? '', inNext[1] ?? '', 4);
    unpaidInM = spanDays(unpaid.first, unpaid.last);
    paidInM = spanDays(paid.first, dayOf(M, daysIn(M)));
    // On the last working day of the month they came to work all the same.
    await worked(person, lastTwo[1] ?? '', '09:30', '18:00');
  });

  it('keeps the version as it was made, names the person, and the next version has the new days', async () => {
    const v1 = await issue(hr, M, 0);
    const line = lineOf(v1, person);
    expect(line).toMatchObject({
      daysPresent: 0,
      paidLeaveDays: paidInM,
      unpaidLeaveDays: unpaidInM,
    });
    const absentBefore = line?.absentDays ?? 0;
    const read = async () =>
      JSON.stringify(
        await asPrincipal(hr, (ctx) =>
          readSalarySheetContent(ctx, { entityId: E, sheetId: v1.sheet.id }),
        ),
      );
    const made = await read();
    expect((await check(M)).changedCount).toBe(0);

    // The question names the one month with a cancelled day whose sheet is made.
    expect(
      await asPrincipal(hr, (ctx) => getLeaveWithdrawal(ctx, { id: paid.id, lastDayKept: null })),
    ).toMatchObject({
      daysReturned: 4,
      daysKept: 0,
      balanceAfter: 0,
      sheetMonths: [dayOf(M, daysIn(M))],
    });
    // Kept to the end of the month, only days of the month with no sheet are cancelled.
    expect(
      (
        await asPrincipal(hr, (ctx) =>
          getLeaveWithdrawal(ctx, { id: paid.id, lastDayKept: dayOf(M, daysIn(M)) }),
        )
      ).sheetMonths,
    ).toEqual([]);

    const cancel = (of: { id: string; last: string }) =>
      run<{ sheetMonths: string[] | null }>(hr, withdrawLeave, {
        id: of.id,
        lastDayKept: null,
        seenToDate: of.last,
        reason: 'They came to work',
      });
    expect((await cancel(paid)).sheetMonths).toEqual([dayOf(M, daysIn(M))]);
    // The day with check-ins is worked, the one with none absent.
    const paidGone = {
      changed: true,
      daysPresent: 1,
      paidLeaveDays: 0,
      unpaidLeaveDays: unpaidInM,
      absentDays: absentBefore + 1,
    };
    expect(await checked(M)).toMatchObject(paidGone);
    expect((await check(M)).changedCount).toBe(1);
    await cancel(unpaid);
    const allGone = {
      daysPresent: 1,
      paidLeaveDays: 0,
      unpaidLeaveDays: 0,
      absentDays: absentBefore + 3,
    };
    expect(await checked(M)).toMatchObject({ changed: true, ...allGone });
    // No version was made and none changed.
    expect((await check(M)).currentVersion).toBe(1);
    expect(await read()).toBe(made);

    const v2 = await issue(hr, M, 1, 'Leave cancelled after the first sheet');
    expect(lineOf(v2, person)).toMatchObject(allGone);
    expect(await read()).toBe(made);
    // The next month's first sheet counts its own days, with no leave.
    const next = await issue(hr, NEXT, 0);
    expect(lineOf(next, person)).toMatchObject({ paidLeaveDays: 0, unpaidLeaveDays: 0 });
  });
});

describe('hr.salary_sheet.file.record and hr.salary_sheet.download', () => {
  const M = 11;
  let sheet: SalarySheetContentDto;

  beforeAll(async () => {
    await staff('hr4 file person', dayOf(1, 1));
    sheet = await issue(hr, M, 0);
  });

  const record = (who: Principal, sha = SHA, entityId = E) =>
    run<SalarySheetFileDto>(who, recordSalarySheetFile, {
      entityId,
      sheetId: sheet.sheet.id,
      bucket: 'test',
      name: 'sheet.xlsx',
      size: 2048,
      sha256: sha,
    });

  it('downloads nothing before the file is stored', async () => {
    expect(
      await failure(hr, downloadSalarySheet, {
        entityId: E,
        month: month(M),
        sheetId: sheet.sheet.id,
      }),
    ).toMatchObject({ code: 'conflict', reason: 'salary_sheet_file_missing' });
  });

  it('is refused at the guard without hr.export, for an agent and outside the request', async () => {
    for (const command of [recordSalarySheetFile, downloadSalarySheet]) {
      const input = {
        entityId: E,
        sheetId: sheet.sheet.id,
        ...(command === recordSalarySheetFile
          ? { bucket: 'test', name: 'sheet.xlsx', size: 1, sha256: SHA }
          : { month: month(M) }),
      };
      for (const p of [lead, principalFor('agent:copilot', [E])]) {
        expect(await failure(p, command, input)).toMatchObject({
          code: 'forbidden',
          stage: 'guard',
        });
      }
      expect(await failure(otherHr, command, input)).toMatchObject({ code: 'forbidden' });
    }
  });

  it('has its row before its bytes, for whoever may make the sheet, and takes up a try that stopped', async () => {
    const reserve = (who: Principal, entityId = E, more: Record<string, unknown> = {}) =>
      run<{ fileId: string; reservation: string }>(who, reserveSalarySheetFile, {
        entityId,
        sheetId: sheet.sheet.id,
        bucket: 'test',
        name: 'sheet.xlsx',
        size: 2048,
        sha256: SHA,
        ...more,
      });
    for (const p of [
      lead,
      principalFor('agent:copilot', [E]),
      principalFor('system:workers', [E]),
    ]) {
      await expect(reserve(p)).rejects.toMatchObject({ code: 'forbidden' });
    }
    // A company outside the request, and another company's sheet.
    await expect(reserve(otherHr)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await reserve(hr)).toEqual({ fileId: sheet.sheet.id, reservation: 'reserved' });
    // Someone else goes on with it, and a day later too, once the sweep has refused the row.
    expect(await reserve(accounts)).toMatchObject({ reservation: 'reserved' });
    await asMigrator(
      (m) => m`update files set status = 'rejected',
                      scan_result = '{"rejectReason": "file_upload_abandoned"}'::jsonb
                where id = ${sheet.sheet.id}`,
    );
    expect(await reserve(hr, E, { size: 2049 })).toMatchObject({ reservation: 'reserved' });
    const [row] = await asMigrator(
      (m) => m<{ status: string }[]>`select status from files where id = ${sheet.sheet.id}`,
    );
    expect(row?.status).toBe('pending');
  });

  it('records the file once under the version’s key; the same bytes again change nothing', async () => {
    const first = await record(hr);
    expect(first).toEqual({
      sheetId: sheet.sheet.id,
      fileId: sheet.sheet.id,
      key: `${String(E)}/salary_sheet/${sheet.sheet.id}.xlsx`,
      recorded: true,
    });
    expect((await record(accounts)).recorded).toBe(false);
    expect(
      await run(hr, reserveSalarySheetFile, {
        entityId: E,
        sheetId: sheet.sheet.id,
        bucket: 'test',
        name: 'sheet.xlsx',
        size: 2048,
        sha256: SHA,
      }),
    ).toMatchObject({ reservation: 'recorded' });
    expect(
      await failure(hr, recordSalarySheetFile, {
        entityId: E,
        sheetId: sheet.sheet.id,
        bucket: 'test',
        name: 'sheet.xlsx',
        size: 2048,
        sha256: 'c'.repeat(64),
      }),
    ).toMatchObject({ code: 'conflict', reason: 'salary_sheet_file_recorded' });
    const list = await asPrincipal(accounts, (ctx) => listSalarySheets(ctx, { entityId: E }));
    expect(list.items.length).toBeGreaterThan(0);
    const versions = await asPrincipal(accounts, (ctx) =>
      listSalarySheetVersions(ctx, { entityId: E, month: month(M) }),
    );
    expect(versions.versions[0]).toMatchObject({
      version: 1,
      fileStored: true,
      madeByName: 'hr4 hr admin',
    });
  });

  it('downloads the stored file for HR, Accounts and the Executive, each download audited', async () => {
    for (const who of [hr, accounts, exec]) {
      const file = await run<SalarySheetDownloadDto>(who, downloadSalarySheet, {
        entityId: E,
        month: month(M),
        sheetId: sheet.sheet.id,
      });
      expect(file).toEqual({
        sheetId: sheet.sheet.id,
        key: `${String(E)}/salary_sheet/${sheet.sheet.id}.xlsx`,
        name: 'sheet.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    }
    // Another month's address answers nothing, and puts nothing on the trail.
    expect(
      await failure(hr, downloadSalarySheet, {
        entityId: E,
        month: month(M - 1),
        sheetId: sheet.sheet.id,
      }),
    ).toMatchObject({ code: 'not_found', reason: 'salary_sheet_missing' });
    const rows = await asMigrator(
      (m) => m<{ actor_principal_id: string; after_json: Record<string, unknown> }[]>`
        select actor_principal_id, after_json from audit_logs
         where command = 'hr.salary_sheet.download' and after_json ->> 'sheetId' = ${sheet.sheet.id}`,
    );
    expect(rows.map((r) => r.actor_principal_id).sort()).toEqual(
      [hr.id, accounts.id, exec.id].sort(),
    );
    for (const row of rows) {
      expect(row.after_json).toEqual({
        sheetId: sheet.sheet.id,
        monthEnd: dayOf(M, daysIn(M)),
        version: 1,
      });
    }
  });
});

describe('a month changed since its check was read (AGENTS.md §5)', () => {
  const M = 12;

  it('is not made into a sheet: the check is read again first', async () => {
    await staff('hr4 read before', dayOf(1, 1));
    const of = { entityId: E, month: month(M) };
    const check = async (ctx: Parameters<typeof checkSalarySheetMonth>[0]) => ({
      figures: (await checkSalarySheetMonth(ctx, of)).figures,
    });
    const press = (seen: { figures: string }) =>
      executeCommand(accounts, { entityIds: [E] }, issueSalarySheet, {
        ...of,
        seenVersion: 0,
        seen,
      });
    // Read while a colleague puts somebody on the staff who joined in the month.
    const seen = await readBefore(accounts, check, {
      by: hr,
      command: createEmployee,
      input: { entityId: E, name: 'hr4 added since', joinedOn: dayOf(M, 16) },
    });
    const told = await toldOf(press(seen));
    expect(told).toMatchObject({ changed: ['figures'], by: null, at: null });
    const made = () =>
      asMigrator(
        (m) => m`select id from salary_sheets
                  where entity_id = ${E} and month_end = ${dayOf(M, daysIn(M))}`,
      );
    expect(await made()).toEqual([]);
    const now = await asPrincipal(accounts, check);
    expect(now).toEqual(told.now);
    const sheet = await press(now);
    expect(sheet.lines.map((l) => l.name)).toContain('hr4 added since');
    expect(await made()).toHaveLength(1);
    // The trail keeps nothing of what the page showed.
    const trail = await asMigrator(
      (m) => m<{ input_json: object }[]>`
        select input_json from audit_logs
         where command = 'hr.salary_sheet.issue' and outcome = 'ok'
           and aggregate_id = ${sheet.sheet.id}`,
    );
    expect(trail.map((row) => row.input_json)).toEqual([{ ...of, seenVersion: 0 }]);
  });

  it('is made for more people than one page of the check shows', async () => {
    await asMigrator(
      (
        m,
      ) => m`insert into employees (id, entity_id, name, phone, office, joined_on, active, created_by)
               select app.uuid_v7(), ${E}, 'hr4 many ' || n, '+919811112222', 'Bikaner',
                      ${dayOf(M, 1)}, true, ${hr.id}
                 from generate_series(1, ${SALARY_SHEET_PAGE_SIZE}) n`,
    );
    const of = { entityId: E, month: month(M) };
    const page = await asPrincipal(accounts, (ctx) => checkSalarySheetMonth(ctx, of));
    expect(page.lines).toHaveLength(SALARY_SHEET_PAGE_SIZE);
    const sheet = await executeCommand(accounts, { entityIds: [E] }, issueSalarySheet, {
      ...of,
      seenVersion: 1,
      reason: 'More people joined',
      seen: { figures: page.figures },
    });
    expect(sheet.lines.length).toBeGreaterThan(SALARY_SHEET_PAGE_SIZE);
  });
});

describe('the month list', () => {
  it('lists the months over, newest first, 12 at a time, each with its current version', async () => {
    const page = await asPrincipal(hr, (ctx) => listSalarySheets(ctx, { entityId: E }));
    expect(page.items).toHaveLength(12);
    const months = page.items.map((i) => i.month);
    expect(months).toEqual([...months].sort().reverse());
    expect(page.nextCursor).not.toBeNull();
  });

  it("begins on the 1st with the month before, the month just ended waiting for its last day's windows", async () => {
    // This file's people joined on 1 January of its year, so its February and March are listed.
    const newestAt = async (now: Date) =>
      (await asPrincipal(hr, (ctx) => listSalarySheets(ctx, { entityId: E }, now))).items[0]?.month;
    expect(await newestAt(new Date(`${dayOf(3, 1)}T23:00:00+05:30`))).toBe(month(1));
    expect(await newestAt(new Date(`${dayOf(3, 2)}T00:00:00+05:30`))).toBe(month(2));
  });

  it('is refused without hr.export', async () => {
    await expect(
      asPrincipal(lead, (ctx) => listSalarySheets(ctx, { entityId: E })),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
