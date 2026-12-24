// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1): salary_sheets, their
// lines and salary_sheet_runs on real row security, on both pools, and HR4's definers. The
// company's holders of hr.export (the Executive, Accounts and the HR Admin) read the sheets, lines,
// runs and files; every other role, every agent, another company's holder and the reporting role
// read nothing and run no definer. No request role writes the tables: a version, its lines and the
// runs it took are written by app.salary_sheet_issue(), which checks in SQL that the lines name the
// month's people each once and that their money equals the ledgers'; a version's file is set once.
// Company 4 holds this file's rows, in a year of 1907 to 1940 (India's time was +05:30 throughout)
// in which it has no sheet, reimbursement run or incentive yet; they are removed at the end, and
// those of a stopped run in the set-up. Every amount is a synthetic test value.
import { hasGrant, newId, ROLE_KEYS, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  principalFor,
} from '../../src/testing/index';

const E = 4;
const OTHER = 1;
/** The years this file works in, and this run's own among them. */
const YEARS = { from: 1907, to: 1940 };
let YEAR: number;
const month = (m: number) => `${String(YEAR)}-${String(m).padStart(2, '0')}`;
const lastDay = (m: number) =>
  `${month(m)}-${String(new Date(Date.UTC(YEAR, m, 0)).getUTCDate()).padStart(2, '0')}`;
/** An instant in the middle of a month, India's time. */
const midMonth = (m: number) => `${month(m)}-15T12:00:00+05:30`;
const SHA = 'e'.repeat(64);
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The database's message for a refused statement (drizzle wraps it as the cause). */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    const named = cause as { message?: string; constraint_name?: string };
    return `${named.message ?? String(cause)} ${named.constraint_name ?? ''}`;
  }
  throw new Error('expected the statement to fail');
}

const as = <T>(who: Principal, query: SQL, reader = false): Promise<T[]> =>
  withRequestContext(who, {}, ({ tx }) => tx.execute(query), { reader }) as Promise<T[]>;

let hr: Principal;
let ruleId: string;
let sheetId: string;
let fileId: string;
/** The month the main sheet is made for, and its people. */
const MAIN = 3;
let alice: { employeeId: string; userId: string };
let bob: { employeeId: string; userId: string };
let leaver: { employeeId: string; userId: string };
/** How many lines the main sheet has: this run's people and any earlier run's still employed. */
let lineCount: number;
let runId: string;
let claimId: string;

/** A person on company 4's staff from `joinedOn`, with a sign-in and a phone. */
async function staff(name: string, joinedOn: string, leftOn: string | null = null) {
  const user = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }], { name });
  const employeeId = newId();
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, phone, joined_on, left_on, active,
                                    created_by)
             values (${employeeId}, ${E}, ${user.id}, ${name}, '+919800000001', ${joinedOn},
                     ${leftOn}, ${leftOn === null}, ${user.id})`,
  );
  return { employeeId, userId: user.id };
}

/** An earned accrual of `amount` for `userId`, released at `releasedAt` and withdrawn at `withdrawnAt`. */
async function incentive(
  userId: string,
  amount: string,
  releasedAt: string,
  withdrawnAt?: string,
): Promise<void> {
  const accrual = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                 month, metric, measure, amount, created_by, created_at)
        values (${accrual}, ${E}, 0, 'accrue', 'accrued', 'earned', ${userId}, ${ruleId},
                ${`${month(1)}-01`}, 'calls', 10, ${amount}, ${hr.id}, ${`${month(1)}-31T12:00:00+05:30`})`;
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

/** A month's reimbursement run paying one claim of `employeeId`. */
async function reimbursed(m: number, employeeId: string, total: string) {
  const [run, claim] = [newId(), newId()];
  await asMigrator((tx) =>
    tx.begin(async (t) => {
      await t`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total, created_by)
        values (${run}, ${E}, ${lastDay(m)}, 1, ${total}, ${hr.id})`;
      await t`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                 manager_approved_by, manager_approved_at, approved_by, approved_at, reimbursed_at,
                 reimbursement_id, created_by)
        values (${claim}, ${E}, ${employeeId}, 'reimbursed', ${total}, ${`${month(m)}-02T10:00:00+05:30`},
                ${hr.id}, ${`${month(m)}-03T10:00:00+05:30`}, ${hr.id}, ${`${month(m)}-04T10:00:00+05:30`},
                ${`${month(m + 1)}-01T10:00:00+05:30`}, ${run}, ${hr.id})`;
    }),
  );
  return { run, claim };
}

interface PersonRow {
  id: string;
  employed: boolean;
}
interface MoneyRow {
  kind: string;
  employee_id: string | null;
  amount: string;
}

/** The lines the database expects for a month: its people with zero days, and their money. */
async function linesFor(m: number, who: Principal = hr): Promise<Record<string, unknown>[]> {
  const people = await as<PersonRow>(
    who,
    sql`select id, employed from app.salary_sheet_people(${E}::smallint, ${lastDay(m)}::date)`,
  );
  const money = await as<MoneyRow>(
    who,
    sql`select kind, employee_id, amount::text as amount
          from app.salary_sheet_money(${E}::smallint, ${lastDay(m)}::date)`,
  );
  const cents = (v: string) => Math.round(Number(v) * 100);
  return people.map((p) => {
    const incentive = money
      .filter((x) => x.kind === 'incentive' && x.employee_id === p.id)
      .reduce((s, x) => s + cents(x.amount), 0);
    const claims = money.filter((x) => x.kind === 'claim' && x.employee_id === p.id);
    const day = p.employed ? 0 : null;
    return {
      employeeId: p.id,
      scheduledDays: day,
      daysPresent: day,
      lateDays: day,
      halfDays: day,
      absentDays: day,
      paidLeaveDays: day,
      unpaidLeaveDays: day,
      holidays: day,
      weeklyOffDays: day,
      undecidedDays: day,
      dayOffWorkedDays: day,
      extraMinutes: day,
      incentiveAmount: (incentive / 100).toFixed(2),
      claimCount: claims.length,
      reimbursedAmount: (claims.reduce((s, x) => s + cents(x.amount), 0) / 100).toFixed(2),
    };
  });
}

const issue = (
  m: number,
  seen: number,
  reason: string | null,
  lines: unknown,
  who: Principal = hr,
): Promise<{ id: string }[]> =>
  as<{ id: string }>(
    who,
    sql`select app.salary_sheet_issue(${E}::smallint, ${lastDay(m)}::date, ${seen}::integer,
                                      ${reason}::text, ${JSON.stringify(lines)}::jsonb) as id`,
  );

/**
 * Removes this file's rows, as the table owner with the append-only triggers set aside: its people
 * of company 4 (named `hr4 …`, joined in its years) with their claims, and the sheets, runs,
 * incentives and rules its HR Admin made in those years. The accounts stay.
 */
async function removeRows(): Promise<void> {
  const [first, last] = [`${String(YEARS.from)}-01-01`, `${String(YEARS.to)}-12-31`];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const makers = tx`select id from users where name = 'hr4 hr'`;
      const sheets = tx`select id from salary_sheets where entity_id = ${E}
                           and month_end between ${first} and ${last} and created_by in (${makers})`;
      await tx`delete from files where purpose = 'salary_sheet' and id in (${sheets})`;
      await tx`delete from salary_sheet_runs where sheet_id in (${sheets})`;
      await tx`delete from salary_sheet_lines where sheet_id in (${sheets})`;
      await tx`delete from salary_sheets where id in (${sheets})`;
      const people = tx`select id from employees where entity_id = ${E} and name like 'hr4 %'
                           and joined_on between ${first} and ${last}`;
      await tx`delete from expense_claims where employee_id in (${people})`;
      await tx`delete from expense_reimbursements where entity_id = ${E}
                 and month_end between ${first} and ${last} and created_by in (${makers})`;
      const rules = tx`select id from incentive_rules where entity_id = ${E}
                          and effective_from between ${first} and ${last}
                          and published_by in (${makers})`;
      await tx`delete from incentive_accruals where rule_id in (${rules})`;
      await tx`delete from incentive_rules where id in (${rules})`;
      await tx`delete from employees where id in (${people})`;
    }),
  );
}

/** One of this file's years in which company 4 has no sheet, reimbursement run or incentive. */
async function freeYear(): Promise<number> {
  const free = await asMigrator(
    (m) => m<{ year: number }[]>`
      select y as year from generate_series(${YEARS.from}::int, ${YEARS.to}::int) y
       where not exists (select 1 from salary_sheets s
                          where s.entity_id = ${E} and extract(year from s.month_end) = y)
         and not exists (select 1 from expense_reimbursements r
                          where r.entity_id = ${E} and extract(year from r.month_end) = y)
         and not exists (select 1 from incentive_accruals a
                          where a.entity_id = ${E}
                            and extract(year from a.created_at at time zone 'Asia/Kolkata') = y)`,
  );
  const picked = free[Math.floor(Math.random() * free.length)];
  if (picked === undefined) {
    throw new Error(
      `company ${String(E)} has a sheet, a run or an incentive in every year of ` +
        `${String(YEARS.from)} to ${String(YEARS.to)}: this suite needs a fresh database`,
    );
  }
  return picked.year;
}

beforeEach(({ onTestFailed }) => {
  onTestFailed(() => {
    console.error(`the salary sheets of this run are in ${String(YEAR)}`);
  });
});

afterAll(async () => {
  await removeRows();
  await closeDb();
});

beforeAll(async () => {
  await removeRows();
  YEAR = await freeYear();
  const hrUser = await createTestUser([{ entityId: E, roleKey: 'hr_admin' }], { name: 'hr4 hr' });
  hr = await createTestPrincipal('hr_admin', [E], { id: hrUser.id });
  ruleId = newId();
  await asMigrator(
    (
      m,
    ) => m`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from, mode,
                                          release_on, published_by)
             select ${ruleId}, ${E}, 'tele_caller_lc', 'calls', coalesce(max(version), 0) + 1,
                    ${`${month(1)}-01`}, 'flat', 'month_confirmed', ${hr.id}
               from incentive_rules where entity_id = ${E} and role_key = 'tele_caller_lc'
                and metric = 'calls'`,
  );
  alice = await staff('hr4 alice', `${month(1)}-01`);
  bob = await staff('hr4 bob', `${month(MAIN)}-10`);
  leaver = await staff('hr4 leaver', `${month(1)}-01`, `${month(1)}-20`);
  await incentive(alice.userId, '300.00', midMonth(MAIN));
  // The leaver was paid in the month after leaving: on the sheet with no days.
  await incentive(leaver.userId, '50.00', midMonth(MAIN));
  ({ run: runId, claim: claimId } = await reimbursed(MAIN, bob.employeeId, '120.50'));
  const [made] = await issue(MAIN, 0, null, await linesFor(MAIN));
  if (made === undefined) throw new Error('no sheet made');
  sheetId = made.id;
  fileId = sheetId;
  const [count] = await asMigrator(
    (m) =>
      m<
        { n: number }[]
      >`select count(*)::int as n from salary_sheet_lines where sheet_id = ${sheetId}`,
  );
  lineCount = count?.n ?? 0;
});

describe('salary sheets: who reads what (docs/07-security.md §3.2)', () => {
  const tables = ['salary_sheets', 'salary_sheet_lines', 'salary_sheet_runs'] as const;
  const mine = (table: (typeof tables)[number]) =>
    table === 'salary_sheets'
      ? sql`select count(*)::int as n from salary_sheets where id = ${sheetId}`
      : sql`select count(*)::int as n from ${sql.raw(table)} where sheet_id = ${sheetId}`;

  it('the company’s hr.export holders read the sheet, its lines and runs on both pools; every other role and agent nothing', async () => {
    for (const role of ROLE_KEYS) {
      const who = principalFor(role, [E]);
      const holds = hasGrant(who.permissions, 'hr.export', 'all');
      for (const reader of [false, true]) {
        for (const table of tables) {
          const [row] = await as<{ n: number }>(who, mine(table), reader);
          const expected = holds ? (table === 'salary_sheet_lines' ? lineCount : 1) : 0;
          expect({ role, table, reader, n: row?.n }).toEqual({ role, table, reader, n: expected });
        }
      }
    }
    expect(
      ROLE_KEYS.filter((r) =>
        hasGrant(principalFor(r, [E]).permissions, 'hr.export', 'all'),
      ).sort(),
    ).toEqual(['accounts', 'executive', 'hr_admin']);
  });

  it('another company’s holder reads nothing, and nobody reads without a company', async () => {
    const other = principalFor('hr_admin', [OTHER]);
    for (const reader of [false, true]) {
      for (const table of tables) {
        const [row] = await as<{ n: number }>(other, mine(table), reader);
        expect(row?.n).toBe(0);
      }
    }
  });

  it('the reporting role reads none of the tables and runs no definer', async () => {
    for (const statement of [
      'select 1 from salary_sheets limit 1',
      'select 1 from salary_sheet_lines limit 1',
      'select 1 from salary_sheet_runs limit 1',
      `select * from app.salary_sheet_people(${E}::smallint, '${lastDay(MAIN)}'::date)`,
      `select * from app.salary_sheet_claims('${sheetId}'::uuid)`,
    ]) {
      const message = await failure(
        asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`set local role readonly_reporter`;
            await tx.unsafe(statement);
          }),
        ),
      );
      expect(message).toMatch(/permission denied/);
    }
  });
});

describe('salary sheet definers refuse anyone without hr.export for the company', () => {
  const calls = (): SQL[] => [
    sql`select * from app.salary_sheet_people(${E}::smallint, ${lastDay(MAIN)}::date)`,
    sql`select * from app.salary_sheet_attendance(${E}::smallint, ${lastDay(MAIN)}::date)`,
    sql`select * from app.salary_sheet_money(${E}::smallint, ${lastDay(MAIN)}::date)`,
    sql`select * from app.salary_sheet_claims(${sheetId}::uuid)`,
    sql`select app.salary_sheet_first_month(${E}::smallint)`,
    sql`select app.salary_sheet_issue(${E}::smallint, ${lastDay(MAIN)}::date, 1, 'Another try', '[]'::jsonb)`,
    sql`select app.salary_sheet_attach_file(${sheetId}::uuid, ${sheetId}::uuid, 'test', 'x', 'x.xlsx', 1, ${SHA})`,
  ];

  it('refuses every role without the grant, every agent and the platform', async () => {
    for (const role of ROLE_KEYS) {
      const who = principalFor(role, [E]);
      if (hasGrant(who.permissions, 'hr.export', 'all')) continue;
      for (const call of calls()) {
        expect(await failure(as(who, call))).toMatch(
          /hr\.export for the company is required|permission denied/,
        );
      }
    }
  });

  it('refuses another company’s holder and a company outside the request', async () => {
    for (const who of [principalFor('hr_admin', [OTHER]), principalFor('executive', [OTHER])]) {
      for (const call of calls()) {
        expect(await failure(as(who, call))).toMatch(/hr\.export for the company is required/);
      }
    }
  });

  it('runs no write on the read-only pool', async () => {
    for (const call of calls().slice(5)) {
      expect(await failure(as(hr, call, true))).toMatch(/permission denied/);
    }
  });
});

describe('salary sheets are append-only, and a version’s file is set once', () => {
  it('no request role inserts, changes or removes a sheet, a line or a run, even with hr.export', async () => {
    for (const statement of [
      sql`insert into salary_sheets (id, entity_id, month_end, version, people_count, created_by)
          values (${newId()}, ${E}, ${lastDay(2)}, 1, 0, ${hr.id})`,
      sql`update salary_sheets set people_count = 0 where id = ${sheetId}`,
      sql`delete from salary_sheet_lines where sheet_id = ${sheetId}`,
      sql`update salary_sheet_lines set incentive_amount = 0 where sheet_id = ${sheetId}`,
      sql`delete from salary_sheet_runs where sheet_id = ${sheetId}`,
    ]) {
      expect(await failure(as(hr, statement))).toMatch(/permission denied/);
    }
  });

  it('refuses even the table owner a change to a line, a run or a sheet but its file', async () => {
    expect(
      await failure(
        asMigrator((m) => m`update salary_sheet_lines set name = 'x' where sheet_id = ${sheetId}`),
      ),
    ).toMatch(/append-only/);
    expect(
      await failure(
        asMigrator((m) => m`delete from salary_sheet_runs where sheet_id = ${sheetId}`),
      ),
    ).toMatch(/append-only/);
    expect(
      await failure(
        asMigrator((m) => m`update salary_sheets set people_count = 9 where id = ${sheetId}`),
      ),
    ).toMatch(/changes only by its file being recorded, once/);
  });

  it('records the file once: the same file again changes nothing, another is refused', async () => {
    const key = `${String(E)}/salary_sheet/${fileId}.xlsx`;
    const attach = (sha: string, k = key) =>
      as<{ ok: boolean }>(
        hr,
        sql`select app.salary_sheet_attach_file(${sheetId}::uuid, ${fileId}::uuid, 'test', ${k},
                                                'sheet.xlsx', 10, ${sha}) as ok`,
      );
    expect(await failure(attach(SHA, `${String(E)}/salary_sheet/${newId()}.xlsx`))).toMatch(
      /salary_sheet_file_key/,
    );
    expect((await attach(SHA))[0]?.ok).toBe(true);
    expect((await attach(SHA))[0]?.ok).toBe(false);
    expect(await failure(attach('d'.repeat(64)))).toMatch(/salary_sheet_file_recorded/);
    expect(
      await failure(
        asMigrator((m) => m`update salary_sheets set file_id = null where id = ${sheetId}`),
      ),
    ).toMatch(/changes only by its file being recorded, once/);
    const [file] = await asMigrator(
      (m) => m<{ purpose: string; status: string; content_type: string; key: string }[]>`
        select purpose, status, content_type, key from files where id = ${fileId}`,
    );
    expect(file).toEqual({ purpose: 'salary_sheet', status: 'ready', content_type: XLSX, key });
  });

  it('lets only hr.export read a sheet’s file, not even the file checks, and no request role insert one', async () => {
    const read = sql`select count(*)::int as n from files where id = ${fileId}`;
    for (const role of ROLE_KEYS) {
      const who = principalFor(role, [E]);
      const [row] = await as<{ n: number }>(who, read);
      expect({ role, n: row?.n }).toEqual({
        role,
        n: hasGrant(who.permissions, 'hr.export', 'all') ? 1 : 0,
      });
    }
    const workers = principalFor('system:workers', [E]);
    expect((await as<{ n: number }>(workers, read))[0]?.n).toBe(0);
    const id = newId();
    expect(
      await failure(
        as(
          workers,
          sql`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                 status, created_by)
              values (${id}, ${E}, 'salary_sheet', 'test', ${`${String(E)}/salary_sheet/${id}.xlsx`},
                      'sheet.xlsx', ${XLSX}, 1, ${SHA}, 'ready', ${workers.id})`,
        ),
      ),
    ).toMatch(/row-level security|permission denied/);
    const [grant] = await asMigrator(
      (m) => m<{ read: string | null; write: string | null }[]>`
        select app.file_purpose_grant('salary_sheet', 'read') as read,
               app.file_purpose_grant('salary_sheet', 'write') as write`,
    );
    expect(grant).toEqual({ read: 'hr.export', write: null });
  });
});

describe('app.salary_sheet_issue checks the people and the money in SQL', () => {
  const M = 5;
  let carol: { employeeId: string; userId: string };
  let dave: { employeeId: string; userId: string };
  let outsider: { employeeId: string; userId: string };

  beforeAll(async () => {
    carol = await staff('hr4 carol', `${month(M)}-01`);
    dave = await staff('hr4 dave', `${month(M)}-01`);
    // Joined after the month: not one of its people.
    outsider = await staff('hr4 outsider', `${month(M + 2)}-01`);
    await incentive(carol.userId, '200.00', midMonth(M));
    await reimbursed(M, dave.employeeId, '75.25');
  });

  it('refuses lines that leave a person out, name one twice or add someone else', async () => {
    const lines = await linesFor(M);
    const named = (l: Record<string, unknown>) => l.employeeId;
    expect(lines.map(named)).toEqual(expect.arrayContaining([carol.employeeId, dave.employeeId]));
    expect(lines.map(named)).not.toContain(outsider.employeeId);
    const without = lines.filter((l) => l.employeeId !== dave.employeeId);
    expect(await failure(issue(M, 0, null, without))).toMatch(/salary_sheet_people_differ/);
    const twice = [...without, ...lines.filter((l) => l.employeeId === carol.employeeId)];
    expect(await failure(issue(M, 0, null, twice))).toMatch(/salary_sheet_people_differ/);
    const extra = [...lines, { ...lines[0], employeeId: outsider.employeeId }];
    expect(await failure(issue(M, 0, null, extra))).toMatch(/salary_sheet_people_differ/);
    const swapped = [...without, { ...lines[0], employeeId: outsider.employeeId }];
    expect(await failure(issue(M, 0, null, swapped))).toMatch(/salary_sheet_people_differ/);
  });

  it('refuses a line whose incentive or reimbursement differs from the ledgers', async () => {
    const lines = await linesFor(M);
    const change = (id: string, patch: Record<string, unknown>) =>
      lines.map((l) => (l.employeeId === id ? { ...l, ...patch } : l));
    expect(
      await failure(issue(M, 0, null, change(carol.employeeId, { incentiveAmount: '200.01' }))),
    ).toMatch(/salary_sheet_money_differs/);
    expect(
      await failure(issue(M, 0, null, change(dave.employeeId, { reimbursedAmount: '0.00' }))),
    ).toMatch(/salary_sheet_money_differs/);
    expect(await failure(issue(M, 0, null, change(dave.employeeId, { claimCount: 2 })))).toMatch(
      /salary_sheet_money_differs/,
    );
    expect(
      await failure(
        issue(M, 0, null, change(carol.employeeId, { reimbursedAmount: '75.25', claimCount: 1 })),
      ),
    ).toMatch(/salary_sheet_money_differs/);
  });

  it('makes the version from lines that hold, takes the month’s run once, and refuses a stale version', async () => {
    const lines = await linesFor(M);
    const [v1] = await issue(M, 0, null, lines);
    expect(v1?.id).toBeDefined();
    expect(await failure(issue(M, 0, null, lines))).toMatch(/salary_sheet_changed/);
    // A later version says why, in 3 to 300 characters.
    expect(await failure(issue(M, 1, null, await linesFor(M)))).toMatch(
      /salary_sheets_reason_check/,
    );
    expect(await failure(issue(M, 1, 'no', await linesFor(M)))).toMatch(
      /salary_sheets_reason_check/,
    );
    const [v2] = await issue(M, 1, 'A day corrected', await linesFor(M));
    const runs = await asMigrator(
      (m) => m<{ sheet_id: string; month_end: string }[]>`
        select r.sheet_id, r.month_end::text as month_end
          from salary_sheet_runs r join expense_claims c on c.reimbursement_id = r.reimbursement_id
         where c.employee_id = ${dave.employeeId}`,
    );
    expect(runs).toEqual([{ sheet_id: v1?.id, month_end: lastDay(M) }]);
    const versions = await as<{ version: number; reason: string | null }>(
      hr,
      sql`select version, reason from salary_sheets
           where entity_id = ${E} and month_end = ${lastDay(M)} order by version`,
    );
    expect(versions).toEqual([
      { version: 1, reason: null },
      { version: 2, reason: 'A day corrected' },
    ]);
    // Version 2's claims keep version 1's run.
    const claims = await as<{ claim_id: string }>(
      hr,
      sql`select claim_id from app.salary_sheet_claims(${v2?.id ?? ''}::uuid)`,
    );
    expect(claims).toHaveLength(1);
  });

  it('reads the month’s runs once: a run being made while a version is made waits, then refuses the stale lines', async () => {
    const R = 8;
    const erin = await staff('hr4 erin', `${month(R)}-01`);
    const lines = await linesFor(R);
    expect(lines.find((l) => l.employeeId === erin.employeeId)).toMatchObject({ claimCount: 0 });
    const run = newId();
    let made: Promise<string> | undefined;
    let waited = false;
    // Accounts' run for the month is being made (FN5): it holds its row until it commits.
    await asMigrator((m) =>
      m.begin(async (t) => {
        await t`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total, created_by)
          values (${run}, ${E}, ${lastDay(R)}, 1, ${'64.00'}, ${hr.id})`;
        await t`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                   manager_approved_by, manager_approved_at, approved_by, approved_at, reimbursed_at,
                   reimbursement_id, created_by)
          values (${newId()}, ${E}, ${erin.employeeId}, 'reimbursed', ${'64.00'},
                  ${`${month(R)}-02T10:00:00+05:30`}, ${hr.id}, ${`${month(R)}-03T10:00:00+05:30`},
                  ${hr.id}, ${`${month(R)}-04T10:00:00+05:30`}, ${`${month(R + 1)}-01T10:00:00+05:30`},
                  ${run}, ${hr.id})`;
        // HR makes the month's sheet from lines read before the run: it waits for the run.
        made = failure(issue(R, 0, null, lines));
        for (let tries = 0; tries < 100 && !waited; tries += 1) {
          const [seen] = await asMigrator(
            (w) => w<{ n: number }[]>`
              select count(*)::int as n from pg_stat_activity
               where wait_event_type = 'Lock' and query like '%salary_sheet_issue%'
                 and pid <> pg_backend_pid()`,
          );
          waited = (seen?.n ?? 0) > 0;
          if (!waited) await new Promise((resolve) => setTimeout(resolve, 50));
        }
      }),
    );
    expect(waited).toBe(true);
    // Once the run is in, the lines without its claim are refused: no version takes the run
    // without its money on a line.
    expect(await made).toMatch(/salary_sheet_money_differs/);
    const taken = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from salary_sheet_runs where reimbursement_id = ${run}`,
    );
    expect(taken[0]?.n).toBe(0);
    // Made again from the month as it stands, the version takes the run with its claim on Erin's line.
    const [v1] = await issue(R, 0, null, await linesFor(R));
    const [line] = await asMigrator(
      (m) => m<{ claim_count: number; reimbursed_amount: string }[]>`
        select claim_count, reimbursed_amount::text as reimbursed_amount from salary_sheet_lines
         where sheet_id = ${v1?.id ?? ''} and employee_id = ${erin.employeeId}`,
    );
    expect(line).toEqual({ claim_count: 1, reimbursed_amount: '64.00' });
    const runs = await asMigrator(
      (m) => m<{ sheet_id: string }[]>`
        select sheet_id from salary_sheet_runs where reimbursement_id = ${run}`,
    );
    expect(runs).toEqual([{ sheet_id: v1?.id }]);
  });

  it('refuses a month not over in India, and a payee not on the staff list', async () => {
    const now = new Date(Date.now() + 330 * 60_000);
    const running = now.toISOString().slice(0, 7);
    const [y, mo] = running.split('-').map(Number) as [number, number];
    const end = `${running}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`;
    expect(
      await failure(
        as(
          hr,
          sql`select app.salary_sheet_issue(${E}::smallint, ${end}::date, 0, null, '[]'::jsonb)`,
        ),
      ),
    ).toMatch(/salary_sheet_month_open/);
    const stranger = await createTestUser([{ entityId: E, roleKey: 'tele_caller_lc' }], {
      name: 'hr4 not on staff',
    });
    await incentive(stranger.id, '10.00', midMonth(M + 1));
    expect(await failure(issue(M + 1, 0, null, await linesFor(M + 1)))).toMatch(
      /salary_sheet_payee_not_on_staff/,
    );
    const [payee] = await as<{ name: string | null; employee_id: string | null }>(
      hr,
      sql`select name, employee_id from app.salary_sheet_money(${E}::smallint, ${lastDay(M + 1)}::date)
           where user_id = ${stranger.id}`,
    );
    expect(payee).toEqual({ name: 'hr4 not on staff', employee_id: null });
  });
});

describe('nothing private in a definer’s answer or a line', () => {
  const FORBIDDEN =
    /phone|^lat$|^lng$|distance|selfie|site|note|reason|category|partner|rate|slab|manager/;

  it('names no private column in any definer’s answer, nor in a line', async () => {
    const rows = await asMigrator(
      (m) => m<{ name: string; result: string }[]>`
        select p.proname as name, pg_catalog.pg_get_function_result(p.oid) as result
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'app' and p.proname in ('salary_sheet_people', 'salary_sheet_attendance',
                 'salary_sheet_money', 'salary_sheet_claims')`,
    );
    expect(rows.map((r) => r.name).sort()).toEqual([
      'salary_sheet_attendance',
      'salary_sheet_claims',
      'salary_sheet_money',
      'salary_sheet_people',
    ]);
    for (const row of rows) {
      const columns = /TABLE\((.*)\)/
        .exec(row.result)?.[1]
        ?.split(', ')
        .map((c) => c.split(' ')[0]);
      expect(columns?.length).toBeGreaterThan(0);
      for (const column of columns ?? []) expect(column).not.toMatch(FORBIDDEN);
    }
    const lineColumns = await asMigrator(
      (m) => m<{ column_name: string }[]>`
        select column_name from information_schema.columns where table_name = 'salary_sheet_lines'`,
    );
    for (const { column_name } of lineColumns) expect(column_name).not.toMatch(FORBIDDEN);
  });

  it('says of leave asked for only whose it is, of the month and the company alone, to its sheet makers', async () => {
    const type = newId();
    // Asked for over the month's first days; asked for in the next month; turned down.
    const [asked, later, refused] = [newId(), newId(), newId()];
    await asMigrator(async (m) => {
      await m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward,
                                       is_paid, created_by)
              values (${type}, ${E}, ${`hr4 leave ${type}`}, 12, false, true, ${hr.id})`;
      const row = (id: string, from: string, to: string, state: string) =>
        m`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date, days,
                                      note, state, requested_by, decided_by, decided_at)
          values (${id}, ${E}, ${alice.employeeId}, ${type}, ${from}, ${to}, 1, 'hr4 private words',
                  ${state}, ${alice.userId}, ${state === 'rejected' ? hr.id : null},
                  ${state === 'rejected' ? midMonth(MAIN) : null})`;
      await row(asked, lastDay(MAIN - 1), `${month(MAIN)}-02`, 'requested');
      await row(later, `${month(MAIN + 1)}-01`, `${month(MAIN + 1)}-02`, 'requested');
      await row(refused, `${month(MAIN)}-20`, `${month(MAIN)}-20`, 'rejected');
    });
    try {
      const facts = sql`select * from app.salary_sheet_attendance(${E}::smallint, ${lastDay(MAIN)}::date)`;
      const accounts = await createTestPrincipal('accounts', [E]);
      for (const [who, reader] of [
        [hr, false],
        [accounts, true],
      ] as const) {
        const rows = await as<Record<string, unknown>>(who, facts, reader);
        const told = rows.filter((r) => r.employee_id === alice.employeeId);
        expect(told).toHaveLength(1);
        const { kind, id, employee_id: person, ...rest } = told[0] ?? {};
        expect({ kind, id, person }).toEqual({
          kind: 'leave_asked',
          id: asked,
          person: alice.employeeId,
        });
        // Neither its days, nor whether it is paid, nor why.
        expect(Object.values(rest).filter((v) => v !== null)).toEqual([]);
        expect(JSON.stringify(rows)).not.toContain('private words');
      }
      // Accounts read no leave of others by themselves: this one fact is all they are told.
      expect(await as(accounts, sql`select id from leave_requests where id = ${asked}`)).toEqual(
        [],
      );
      for (const who of [
        await createTestPrincipal('general_manager', [E]),
        await createTestPrincipal('hr_admin', [OTHER]),
      ]) {
        expect(await failure(as(who, facts))).toMatch(/hr\.export for the company is required/);
      }
    } finally {
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`delete from leave_requests where leave_type_id = ${type}`;
          await tx`delete from leave_types where id = ${type}`;
        }),
      );
    }
  });

  it('never answers a person’s phone', async () => {
    const answers = await Promise.all([
      as(hr, sql`select * from app.salary_sheet_people(${E}::smallint, ${lastDay(MAIN)}::date)`),
      as(
        hr,
        sql`select * from app.salary_sheet_attendance(${E}::smallint, ${lastDay(MAIN)}::date)`,
      ),
      as(hr, sql`select * from app.salary_sheet_money(${E}::smallint, ${lastDay(MAIN)}::date)`),
      as(hr, sql`select * from app.salary_sheet_claims(${sheetId}::uuid)`),
      as(hr, sql`select * from salary_sheet_lines where sheet_id = ${sheetId}`),
    ]);
    const text = JSON.stringify(answers);
    expect(text).toContain(alice.employeeId);
    expect(text).toContain(claimId);
    expect(text).not.toContain('9800000001');
  });

  it('answers each of the month’s people once, the leaver paid after leaving with no days', async () => {
    const people = await as<{ id: string; employed: boolean }>(
      hr,
      sql`select id, employed from app.salary_sheet_people(${E}::smallint, ${lastDay(MAIN)}::date)`,
    );
    const ids = people.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(
      people.filter((p) => [alice.employeeId, bob.employeeId, leaver.employeeId].includes(p.id)),
    ).toEqual(
      expect.arrayContaining([
        { id: alice.employeeId, employed: true },
        { id: bob.employeeId, employed: true },
        { id: leaver.employeeId, employed: false },
      ]),
    );
    const [run] = await as<{ n: number }>(
      hr,
      sql`select count(*)::int as n from salary_sheet_runs where reimbursement_id = ${runId}`,
    );
    expect(run?.n).toBe(1);
  });
});
