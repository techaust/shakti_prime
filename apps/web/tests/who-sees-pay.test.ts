import {
  newId,
  STAFF_ROLE_KEYS,
  type Principal,
  type ReadAttendanceDecisionInput,
  type StaffRoleKey,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  createTestUser,
  forbiddenFields,
  testTag,
} from '@shakti/db/testing';
import { createTranslator } from 'next-intl';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';

// Who is given pay and the personal details of staff (docs/runs/phase7/vs-people-hr.md point 5): what
// every server action behind My people answers each of the eleven roles, of one company, of another
// and of both at once, walked for figures and words that stand on one record only. The signed-in
// caller is a stand-in; the actions and the database are real. What the rendered pages carry is the
// journey's (`e2e/who-sees-pay.spec.ts`).

const request = vi.hoisted((): { principal: Principal | undefined } => ({ principal: undefined }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'paletteFound') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
vi.mock('../src/auth/current-principal', () => ({
  ACTIVE_ENTITY_COOKIE: 'entity',
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
  currentSession: () => Promise.resolve(undefined),
  // The callers hold the same role in every company they view.
  currentPrincipalIn: (entityId: number) =>
    Promise.resolve(
      request.principal?.entityIds.includes(entityId) === true
        ? { ...request.principal, entityIds: [entityId] }
        : undefined,
    ),
}));

const attendance = await import('../src/actions/attendance');
const hr = await import('../src/actions/hr');
const incentives = await import('../src/actions/incentives');
const sheets = await import('../src/actions/salary-sheets');
const { getMyExpenses } = await import('../src/actions/expenses');
const { exportReport } = await import('../src/actions/reports');

const OWN = 1;
const OTHER = 4;
const COMPANIES = [OWN, OTHER] as const;
const TAG = testTag(8);
/** A month no other suite closes, long over. */
const MONTH = '1986-03';
const DAY = '1986-03-05';

/**
 * What stands on one person's record alone. Pay: an incentive that waits, one released in the month
 * and a claim paid with it. Personal: the phone, the words of leave, of its cancelling and of a
 * correction, and the photo of a check-in.
 */
const SECRETS = [
  'waiting',
  'released',
  'claim',
  'phone',
  'leaveNote',
  'whyCancelled',
  'correction',
  'photo',
] as const;
type Secret = (typeof SECRETS)[number];

interface Person {
  label: string;
  entityId: number;
  employeeId: string;
  userId: string;
  leaveId: string;
  checkIn: string;
  correctionId: string;
  secrets: Record<Secret, string>;
}

const people: Person[] = [];
const METRICS = ['calls', 'qualified'] as const;
/** The rule of each company and metric: a person's month under one is worked out once. */
const rules = new Map<string, string>();
const kinds = new Map<number, string>();
const runs = new Map<number, string>();
const callers = new Map<StaffRoleKey, string>();
let maker: string;

/** Amounts no two records share, and that no sum of them is. */
const amount = (n: number, part: number) =>
  `${String(3000 + n * 131 + part * 2711)}.${String(17 + part * 23)}`;

async function person(
  label: string,
  entityId: number,
  userId: string,
  managerId: string | null,
  paid = true,
): Promise<Person> {
  const n = people.length + 1;
  const one: Person = {
    label,
    entityId,
    employeeId: newId(),
    userId,
    leaveId: newId(),
    checkIn: newId(),
    correctionId: newId(),
    secrets: {
      waiting: amount(n, 0),
      released: amount(n, 1),
      claim: amount(n, 2),
      phone: `+9198${String(70_000_000 + Math.floor(Math.random() * 9_000_000) * 3 + n)}`,
      leaveNote: `Leave words ${TAG} ${String(n)}.`,
      whyCancelled: `Cancel words ${TAG} ${String(n)}.`,
      correction: `Correction words ${TAG} ${String(n)}.`,
      photo: newId(),
    },
  };
  if (paid) people.push(one);
  const s = one.secrets;
  const [byCalls, byQualified] = METRICS.map((x) => rules.get(`${String(entityId)}/${x}`) ?? '');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into employees (id, entity_id, user_id, name, phone, manager_id, joined_on, created_by)
               values (${one.employeeId}, ${entityId}, ${userId}, ${`Pay ${TAG} ${label}`}, ${s.phone},
                       ${managerId}, '1986-01-01', ${maker})`;
      if (!paid) return;
      await tx`set local session_replication_role = replica`;
      await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date, to_date,
                 days, state, note, requested_by, decided_by, decided_at, withdrawn_by, withdrawn_at,
                 withdraw_reason, approved_to_date)
               values (${one.leaveId}, ${entityId}, ${one.employeeId}, ${kinds.get(entityId) ?? ''},
                       '1986-03-06', '1986-03-06', 1, 'approved', ${s.leaveNote}, ${userId}, ${maker},
                       now(), ${maker}, now(), ${s.whyCancelled}, '1986-03-07')`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat, lng,
                 accuracy_m, distance_m, within_geofence, needs_review, selfie_file_id, created_by,
                 created_at)
               values (${one.checkIn}, ${entityId}, ${one.employeeId}, 'office_in',
                       ${`${DAY}T09:30:00+05:30`}, 28.0229, 73.3119, 10, 900, false, true, ${s.photo},
                       ${userId}, ${`${DAY}T09:30:00+05:30`})`;
      await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at,
                 check_out_at, reason, state, requested_by)
               values (${one.correctionId}, ${entityId}, ${one.employeeId}, '1986-03-07',
                       '1986-03-07T09:30:00+05:30', '1986-03-07T18:00:00+05:30', ${s.correction},
                       'requested', ${userId})`;
      const accrual = newId();
      await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id, rule_id,
                 month, metric, measure, amount, created_by, created_at)
               values (${newId()}, ${entityId}, 0, 'accrue', 'accrued', 'earned', ${userId},
                       ${byCalls ?? ''}, ${`${MONTH}-01`}, 'calls', 1, ${s.waiting}, ${maker}, '1986-03-15T12:00:00Z'),
                      (${accrual}, ${entityId}, 0, 'accrue', 'accrued', 'earned', ${userId},
                       ${byQualified ?? ''}, ${`${MONTH}-01`}, 'qualified', 1, ${s.released}, ${maker}, '1986-03-15T12:00:00Z')`;
      await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state, user_id,
                 rule_id, amount, created_by, created_at)
               values (${newId()}, ${entityId}, ${accrual}, 1, 'release', 'released', ${userId},
                       ${byQualified ?? ''}, ${s.released}, ${maker}, '1986-03-20T12:00:00Z')`;
      await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                 manager_approved_by, manager_approved_at, approved_by, approved_at, reimbursed_at,
                 reimbursement_id, created_by)
               values (${newId()}, ${entityId}, ${one.employeeId}, 'reimbursed', ${s.claim},
                       '1986-03-10T12:00:00Z', ${maker}, '1986-03-11T12:00:00Z', ${maker},
                       '1986-03-12T12:00:00Z', '1986-03-31T12:00:00Z', ${runs.get(entityId) ?? ''},
                       ${userId})`;
    }),
  );
  return one;
}

/** Takes away this file's rows, an earlier run's too: its month is fixed, and what waits would wait on. */
async function removeOwn(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const staff = tx`select id from employees where joined_on = '1986-01-01' and name like 'Pay %'`;
      await tx`delete from incentive_accruals where rule_id in
                 (select id from incentive_rules where effective_from = '1986-01-01')`;
      await tx`delete from incentive_closes where month = ${`${MONTH}-01`}`;
      await tx`delete from incentive_rules where effective_from = '1986-01-01'`;
      await tx`delete from expense_claims where employee_id in (${staff})`;
      await tx`delete from expense_reimbursements where month_end = '1986-03-31'`;
      await tx`delete from leave_requests where employee_id in (${staff})`;
      await tx`delete from regularisations where employee_id in (${staff})`;
      await tx`delete from attendance_events where employee_id in (${staff})`;
      await tx`delete from employees where id in (${staff})`;
      await tx`update leave_types set archived_at = now()
                where name like 'Pay kind %' and archived_at is null`;
    }),
  );
}

beforeAll(async () => {
  await removeOwn();
  maker = (await createTestUser([{ entityId: OWN, roleKey: 'hr_admin' }])).id;
  for (const entityId of COMPANIES) {
    const [kind, run] = [newId(), newId()];
    runs.set(entityId, run);
    kinds.set(entityId, kind);
    await asMigrator(async (m) => {
      await m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                       created_by)
              values (${kind}, ${entityId}, ${`Pay kind ${TAG}`}, 6, false, true, ${maker})`;
      await m`insert into incentive_closes (id, entity_id, month, closed_by)
              values (${newId()}, ${entityId}, ${`${MONTH}-01`}, ${maker})`;
      // Its total is no one person's.
      await m`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total,
                created_by, created_at)
              values (${run}, ${entityId}, '1986-03-31', 1, 99999999.99, ${maker},
                      '1986-03-31T12:00:00Z')`;
      for (const metric of METRICS) {
        const rule = newId();
        rules.set(`${String(entityId)}/${metric}`, rule);
        await m`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from,
                                             mode, release_on, published_by)
                select ${rule}, ${entityId}, 'field_engineer', ${metric}, coalesce(max(version), 0) + 1,
                       '1986-01-01', 'flat', 'month_confirmed', ${maker}
                  from incentive_rules
                 where entity_id = ${entityId} and role_key = 'field_engineer' and metric = ${metric}`;
      }
    });
    const stranger = await createTestUser([{ entityId, roleKey: 'field_engineer' }]);
    await person(`stranger ${String(entityId)}`, entityId, stranger.id, null);
  }
  for (const role of STAFF_ROLE_KEYS) {
    const caller = await createTestUser([{ entityId: OWN, roleKey: role }]);
    callers.set(role, caller.id);
    const self = await person(`${role} self`, OWN, caller.id, null);
    const managed = await createTestUser([{ entityId: OWN, roleKey: 'field_engineer' }]);
    await person(`${role} team`, OWN, managed.id, self.employeeId);
  }
});

afterAll(async () => {
  await removeOwn();
  await closeAuthDb();
  await closeOutboxDb();
  await closeDb();
});

/** Every page of a read, or its refusal. */
async function pages(
  read: (cursor: string | undefined) => Promise<unknown>,
): Promise<readonly unknown[]> {
  const given: unknown[] = [];
  let cursor: string | undefined;
  do {
    const answer = (await read(cursor)) as {
      ok: boolean;
      data?: { nextCursor: string | null };
    };
    given.push(answer);
    cursor = answer.data?.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return given;
}

/** All that the actions behind Staff, Leave, Attendance, Incentives and Salary sheets answer a caller. */
async function everyAnswer(who: Principal): Promise<unknown[]> {
  request.principal = who;
  const next = (cursor: string | undefined) => (cursor === undefined ? {} : { cursor });
  const given: unknown[] = [
    await getMyExpenses(),
    await hr.getLeaveScreen(),
    await incentives.readOwnIncentiveLines(),
    await attendance.readMyAttendanceMonth({ month: MONTH }),
    await pages((c) => hr.listEmployees({ q: TAG, limit: 200, includeLeft: true, ...next(c) })),
  ];
  for (const view of ['missing', 'here', 'left'] as const) {
    given.push(await pages((c) => hr.listStaff({ view, q: TAG, limit: 100, ...next(c) })));
  }
  for (const entityId of COMPANIES) {
    const month = { entityId, month: MONTH };
    given.push(
      await hr.getHrChoices({ entityId }),
      await hr.readLeaveAway({ entityId, fromDate: '1986-03-01', toDate: '1986-03-31' }),
      await attendance.readAttendanceDayCounts({ entityId, date: DAY }),
      await attendance.listRegularisations({ entityId }),
      await attendance.listCheckInsToReview({ entityId }),
      await pages((c) => attendance.listAttendanceToDecide({ entityId, limit: 100, ...next(c) })),
      await pages((c) => attendance.readTeamAttendanceDay({ entityId, date: DAY, ...next(c) })),
      await pages((c) => attendance.readTeamAttendanceMonth({ ...month, ...next(c) })),
      await incentives.listIncentiveMonths({ entityId }),
      await incentives.readIncentiveMonthSummary(month),
      await pages((c) => incentives.listIncentiveMonth({ ...month, ...next(c) })),
      await pages((c) => incentives.listIncentivePayees({ ...month, kind: 'person', ...next(c) })),
      await incentives.listIncentivePayees({ ...month, kind: 'partner' }),
      await exportReport({
        report: 'incentive_statements',
        entityId,
        filters: { month: MONTH },
      }),
      await sheets.listSalarySheets({ entityId }),
      await sheets.listSalarySheetVersions(month),
      await sheets.readSalarySheetElsewhere(month),
      await pages((c) => sheets.checkSalarySheetMonth({ ...month, cursor: c ?? null })),
    );
  }
  for (const p of people) {
    const { entityId, employeeId } = p;
    const decision = (kind: ReadAttendanceDecisionInput['kind'], id: string) =>
      attendance.readAttendanceDecision({ entityId, kind, id });
    given.push(
      await hr.getEmployee({ id: employeeId }),
      await hr.readPersonFigures({ employeeId, month: MONTH }),
      await hr.readLeaveRequest({ id: p.leaveId }),
      await hr.readLeaveVisits({ id: p.leaveId }),
      await hr.readLastDayVisits({ id: employeeId, leftOn: DAY }),
      await hr.getLeaveWithdrawal({ id: p.leaveId }),
      await decision('check_in', p.checkIn),
      await decision('correction', p.correctionId),
      await incentives.readIncentiveStatement({
        entityId,
        month: MONTH,
        payeeKind: 'person',
        payeeId: p.userId,
      }),
    );
  }
  return given;
}

/** The secrets found in what a caller was given, by whose record they stand on. */
async function given(who: Principal): Promise<Record<string, Secret[]>> {
  const answers = await everyAnswer(who);
  // No answer to anybody carries where a phone was, or a field for an identity paper or an account.
  expect(
    forbiddenFields(answers, {
      keys: ['lat', 'lng', 'address', 'aadhaar', 'pan', 'bankAccount', 'ifsc', 'dateOfBirth'],
    }),
  ).toEqual([]);
  const found = people.map((p) => [
    p.label,
    SECRETS.filter((s) => forbiddenFields(answers, { texts: [p.secrets[s]] }).length > 0),
  ]);
  return Object.fromEntries(found.filter(([, secrets]) => (secrets?.length ?? 0) > 0)) as Record<
    string,
    Secret[]
  >;
}

const ALL: Secret[] = [...SECRETS];
const PAY: Secret[] = ['waiting', 'released', 'claim'];
/** Everybody reads their own pay and the words of their leave, never the photo or HR's number. */
const MINE: Secret[] = [...PAY, 'leaveNote', 'whyCancelled'];
/** Nobody decides a correction of their own, so its words are with whoever does. */
const HR_SELF = ALL.filter((s) => s !== 'correction');
const LEAVE_WORDS: Secret[] = ['leaveNote', 'whyCancelled'];
/** What the salary sheet for the CA carries: what was paid out in the month, not what waits. */
const SHEET: Secret[] = ['released', 'claim'];

/** What a role is given of itself, of the people it manages, and of everybody else in a company. */
const GIVEN: Record<StaffRoleKey, { self: Secret[]; team: Secret[]; rest: Secret[] }> = {
  executive: { self: HR_SELF, team: ALL, rest: ALL },
  hr_admin: { self: HR_SELF, team: ALL, rest: ALL },
  general_manager: { self: MINE, team: [...LEAVE_WORDS, 'correction'], rest: LEAVE_WORDS },
  sales_team_lead: { self: MINE, team: [...LEAVE_WORDS, 'correction'], rest: [] },
  project_manager: { self: MINE, team: ['correction'], rest: [] },
  accounts: { self: MINE, team: SHEET, rest: SHEET },
  tele_caller_cc: { self: MINE, team: [], rest: [] },
  tele_caller_lc: { self: MINE, team: [], rest: [] },
  store_manager: { self: MINE, team: [], rest: [] },
  inventory_manager: { self: MINE, team: [], rest: [] },
  field_engineer: { self: MINE, team: [], rest: [] },
};

/** The same by whose record it is, for a caller of these companies. */
function expected(role: StaffRoleKey, scope: readonly number[]): Record<string, Secret[]> {
  const of = GIVEN[role];
  return Object.fromEntries(
    people
      .filter((p) => scope.includes(p.entityId))
      .map((p): [string, Secret[]] => [
        p.label,
        p.label === `${role} self` ? of.self : p.label === `${role} team` ? of.team : of.rest,
      ])
      .filter(([, secrets]) => secrets.length > 0),
  );
}

describe('pay and personal details, in what the server answers', () => {
  it.each(STAFF_ROLE_KEYS)('%s, of one company, of another and of both', async (role) => {
    const id = callers.get(role) ?? '';
    for (const scope of [[OWN], [OTHER], [OWN, OTHER]]) {
      const seen = await given(await createTestPrincipal(role, scope, { id }));
      expect(seen, `of ${scope.join(' and ')}`).toEqual(expected(role, scope));
    }
  });

  it('knows what the whole month came to only where HR and the Executive ask', async () => {
    for (const role of STAFF_ROLE_KEYS) {
      request.principal = await createTestPrincipal(role, [OWN], { id: callers.get(role) ?? '' });
      const summary = await incentives.readIncentiveMonthSummary({ entityId: OWN, month: MONTH });
      const missing = await hr.listStaff({ view: 'missing', q: TAG });
      if (role === 'executive' || role === 'hr_admin') {
        expect(summary).toMatchObject({ ok: true, data: { payees: { person: 23 } } });
        expect(missing).toMatchObject({ ok: true });
      } else {
        expect(summary).toMatchObject({ ok: false, error: 'forbidden' });
        expect(missing).toMatchObject({ ok: false, error: 'forbidden' });
      }
    }
  });

  it('gives the sums of the question before a sheet only to who makes it, and in no other company', async () => {
    const paise = (of: Secret) =>
      people
        .filter((p) => p.entityId === OWN)
        .reduce((sum, p) => sum + Math.round(Number(p.secrets[of]) * 100), 0);
    const totals = {
      incentives: (paise('released') / 100).toFixed(2),
      claims: (paise('claim') / 100).toFixed(2),
    };
    for (const role of STAFF_ROLE_KEYS) {
      const makes = role === 'executive' || role === 'hr_admin' || role === 'accounts';
      for (const scope of [[OWN], [OTHER]]) {
        request.principal = await createTestPrincipal(role, scope, { id: callers.get(role) ?? '' });
        const check = await sheets.checkSalarySheetMonth({ entityId: OWN, month: MONTH });
        const both = await sheets.readSalarySheetElsewhere({ entityId: OWN, month: MONTH });
        if (makes && scope[0] === OWN) {
          expect(check, role).toMatchObject({ ok: true, data: { totals } });
          expect(both, role).toMatchObject({ ok: true, data: { count: 0 } });
        } else {
          expect(check, role).toMatchObject({ ok: false, error: 'forbidden' });
          expect(both, role).toMatchObject({ ok: false, error: 'forbidden' });
          expect(JSON.stringify([check, both])).not.toContain(totals.incentives);
        }
      }
    }
  });

  it('names who is on another company’s staff too only to who makes the sheets of both', async () => {
    const [mine] = people.filter((p) => p.entityId === OWN);
    if (mine === undefined) throw new Error('nobody is on the staff');
    // The same sign-in on the other company's staff, in the same month.
    const there = await person('both', OTHER, mine.userId, null, false);
    const names = async (role: StaffRoleKey, scope: number[]) => {
      request.principal = await createTestPrincipal(role, scope, { id: callers.get(role) ?? '' });
      const answer = await sheets.readSalarySheetElsewhere({ entityId: OWN, month: MONTH });
      return answer.ok ? answer.data : answer.error;
    };
    const one = {
      count: 1,
      people: [{ employeeId: mine.employeeId, name: `Pay ${TAG} ${mine.label}` }],
    };
    for (const role of ['executive', 'hr_admin', 'accounts'] as const) {
      const both = await names(role, [OWN, OTHER]);
      expect(both, role).toEqual(one);
      // Nothing of the other company: not its record, nor that there is one, to who works here alone.
      expect(JSON.stringify(both)).not.toContain(there.employeeId);
      expect(await names(role, [OWN]), role).toEqual({ count: 0, people: [] });
    }
    expect(await names('general_manager', [OWN, OTHER])).toBe('forbidden');
  });

  it('names nobody who left one company the day before they joined the other', async () => {
    const mover = await createTestUser([{ entityId: OWN, roleKey: 'field_engineer' }]);
    const here = await person('mover', OWN, mover.id, null, false);
    const there = await person('mover', OTHER, mover.id, null, false);
    const joins = (on: string) =>
      asMigrator((m) => m`update employees set joined_on = ${on} where id = ${there.employeeId}`);
    await asMigrator(
      (m) => m`update employees set left_on = ${`${MONTH}-15`}, active = false
                where id = ${here.employeeId}`,
    );
    request.principal = await createTestPrincipal('accounts', [OWN, OTHER], {
      id: callers.get('accounts') ?? '',
    });
    const named = async () => {
      const answer = await sheets.readSalarySheetElsewhere({ entityId: OWN, month: MONTH });
      if (!answer.ok) throw new Error(answer.error);
      expect(JSON.stringify(answer.data)).not.toContain(`${MONTH}-1`);
      return answer.data.people.some((p) => p.employeeId === here.employeeId);
    };
    try {
      await joins(`${MONTH}-16`);
      expect(await named()).toBe(false);
      // One day on both: a day worked there is a day absent here.
      await joins(`${MONTH}-15`);
      expect(await named()).toBe(true);
    } finally {
      // The day by which this file takes its own rows away.
      await joins('1986-01-01');
    }
  });
});
