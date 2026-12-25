import {
  newId,
  STAFF_ROLE_KEYS,
  type LeavePreviewInput,
  type Principal,
  type StaffRoleKey,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  asMigrator,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestUser,
  SWEEP_POOLS,
  testTag,
  type SweepPool,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readAttendanceDayCounts } from '../../src/queries/hr/attendance';
import {
  listAttendanceToDecide,
  readAttendanceDecision,
} from '../../src/queries/hr/attendance-to-decide';
import {
  listIncentivePayees,
  readIncentiveMonthSummary,
  readOwnIncentiveLines,
} from '../../src/queries/hr/incentives';
import { readLeaveRequest } from '../../src/queries/hr/hr';
import { readLeaveAway, readLeavePreview } from '../../src/queries/hr/leave-reads';
import { checkSalarySheetMonth } from '../../src/queries/hr/salary-sheets';
import { listStaff, readPersonFigures } from '../../src/queries/hr/staff';

/**
 * The reads of My work and people by role and company (docs/runs/phase7/vs-people.md, the early
 * check): each of the eleven staff roles in their own company, in another company and with two
 * companies at once, as `app_user` and as `app_reader`. In each of the two companies there are a
 * person the caller manages (in their own company), a person nobody manages, and the caller's own
 * record in their own company only; each is on leave one day, has a check-in to decide and, in the
 * month of 1985, an incentive.
 */

const OWN = 1;
const OTHER = 4;
const TAG = testTag(8);
const DAY = '2043-03-04';
const MONTH = '1985-02';
const NOW = new Date('2043-03-10T06:00:00Z');

type Label = 'self' | 'managed' | 'unmanaged' | 'elsewhere';

interface One {
  employeeId: string;
  userId: string;
  checkIn: string;
  leave: string;
}

interface World {
  role: StaffRoleKey;
  callerId: string;
  people: Record<Label, One>;
}

const worlds = new Map<StaffRoleKey, World>();
const rules = new Map<number, string>();
const leaveTypes = new Map<number, string>();
let maker: string;

const entityOf = (label: Label) => (label === 'elsewhere' ? OTHER : OWN);

async function world(role: StaffRoleKey): Promise<World> {
  const caller = await createTestUser([{ entityId: OWN, roleKey: role }], {
    name: `Roles ${TAG} ${role} self`,
  });
  const people = {} as Record<Label, One>;
  for (const label of ['self', 'managed', 'unmanaged', 'elsewhere'] as const) {
    const entityId = entityOf(label);
    const name = `Roles ${TAG} ${role} ${label}`;
    const userId =
      label === 'self'
        ? caller.id
        : (await createTestUser([{ entityId, roleKey: 'tele_caller_lc' }], { name })).id;
    const one = { employeeId: newId(), userId, checkIn: newId(), leave: newId() };
    people[label] = one;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into employees (id, entity_id, user_id, name, manager_id, joined_on, created_by)
                 values (${one.employeeId}, ${entityId}, ${userId}, ${name},
                         ${label === 'managed' ? people.self.employeeId : null}, '2026-01-01', ${maker})`;
        // The photos and rules' figures are not what is read here, so no file is made.
        await tx`set local session_replication_role = replica`;
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                   to_date, days, state, note, requested_by, decided_by, decided_at)
                 values (${one.leave}, ${entityId}, ${one.employeeId}, ${leaveTypes.get(entityId) ?? ''},
                         ${DAY}, ${DAY}, 1, 'approved', ${`private ${TAG}`}, ${maker}, ${maker}, now())`;
        await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                   lng, accuracy_m, distance_m, within_geofence, needs_review, selfie_file_id,
                   created_by, created_at)
                 values (${one.checkIn}, ${entityId}, ${one.employeeId}, 'office_in',
                         '2043-03-05T09:30:00+05:30', 28.0229, 73.3119, 10, 900, false, true,
                         ${newId()}, ${userId}, '2043-03-05T09:30:00+05:30')`;
        await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id,
                   rule_id, month, metric, measure, amount, created_by)
                 values (${newId()}, ${entityId}, 0, 'accrue', 'accrued', 'earned', ${userId},
                         ${rules.get(entityId) ?? ''}, ${`${MONTH}-01`}, 'calls', 1, 10, ${maker})`;
      }),
    );
  }
  return { role, callerId: caller.id, people };
}

/**
 * Removes this file's rows, an earlier run's too: its days are fixed and who is away on one names
 * only so many, a check-in of a year to come would wait in every later run's queue, and a rule of
 * 1985 would owe its months to the close.
 */
async function removeOwn(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from incentive_accruals
                where entity_id in (${OWN}, ${OTHER}) and month = ${`${MONTH}-01`}`;
      await tx`delete from incentive_closes
                where entity_id in (${OWN}, ${OTHER}) and month = ${`${MONTH}-01`}`;
      await tx`delete from incentive_rules
                where entity_id in (${OWN}, ${OTHER}) and effective_from = '1985-01-01'`;
      await tx`delete from leave_requests where leave_type_id in
                 (select id from leave_types where name like 'Roles kind %')`;
      await tx`delete from attendance_events where occurred_at >= '2043-03-01'
                and occurred_at < '2043-04-01' and created_at = '2043-03-05T09:30:00+05:30'`;
    }),
  );
}

beforeAll(async () => {
  await removeOwn();
  maker = (await createTestUser([{ entityId: OWN, roleKey: 'hr_admin' }])).id;
  for (const entityId of [OWN, OTHER]) {
    const [rule, type] = [newId(), newId()];
    rules.set(entityId, rule);
    leaveTypes.set(entityId, type);
    await asMigrator(async (m) => {
      await m`insert into leave_types (id, entity_id, name, days_per_year, carries_forward, is_paid,
                                       created_by)
              values (${type}, ${entityId}, ${`Roles kind ${TAG}`}, 6, false, true, ${maker})`;
      await m`insert into incentive_closes (id, entity_id, month, closed_by)
              values (${newId()}, ${entityId}, ${`${MONTH}-01`}, ${maker})`;
      await m`insert into incentive_rules (id, entity_id, role_key, metric, version, effective_from,
                                           mode, release_on, published_by)
              select ${rule}, ${entityId}, 'tele_caller_lc', 'calls', coalesce(max(version), 0) + 1,
                     '1985-01-01', 'flat', 'month_confirmed', ${maker}
                from incentive_rules
               where entity_id = ${entityId} and role_key = 'tele_caller_lc' and metric = 'calls'`;
    });
  }
  for (const role of STAFF_ROLE_KEYS) worlds.set(role, await world(role));
});

afterAll(async () => {
  await removeOwn();
  await closeDb();
});

/** Whose rows a read answers, by the role's own people; or the refusal's code. */
type Seen = Label[] | string;

const LABELS: readonly Label[] = ['self', 'managed', 'unmanaged', 'elsewhere'];

/** What each read answers one caller, about the companies `asked` in turn. */
async function readsOf(
  who: Principal,
  pool: SweepPool,
  w: World,
  asked: number,
): Promise<Record<string, unknown>> {
  const ask = <T>(fn: (ctx: RequestContext) => Promise<T>): Promise<T | string> =>
    asPrincipalOn(who, pool, fn).catch((e: unknown) => {
      const code = (e as { code?: string }).code;
      if (code !== 'forbidden' && code !== 'not_found') throw e;
      return code;
    });
  const among = (ids: readonly string[], key: 'employeeId' | 'userId'): Label[] =>
    LABELS.filter((l) => ids.includes(w.people[l][key]));
  const seen = <T>(answer: T | string, of: (a: T) => Label[]): Seen =>
    typeof answer === 'string' ? answer : of(answer);
  const here = LABELS.filter((l) => entityOf(l) === asked);

  const away = await ask((ctx) =>
    readLeaveAway(ctx, { entityId: asked, fromDate: DAY, toDate: DAY }),
  );
  const queue = await ask(async (ctx) => {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listAttendanceToDecide(ctx, {
        entityId: asked,
        limit: 100,
        ...(cursor === undefined ? {} : { cursor }),
      });
      ids.push(...page.rows.map((r) => r.employeeId));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return ids;
  });
  const decide: Label[] = [];
  const photo: Label[] = [];
  const preview: Label[] = [];
  const request: Label[] = [];
  const figures: Record<string, string[]> = {};
  for (const label of here) {
    const one = w.people[label];
    const decision = await ask((ctx) =>
      readAttendanceDecision(ctx, { entityId: asked, kind: 'check_in', id: one.checkIn }, NOW),
    );
    if (typeof decision !== 'string') {
      decide.push(label);
      if ('selfieFileId' in decision) photo.push(label);
    }
    const input: LeavePreviewInput = {
      employeeId: one.employeeId,
      leaveTypeId: leaveTypes.get(asked) ?? '',
      fromDate: DAY,
      toDate: DAY,
    };
    if (typeof (await ask((ctx) => readLeavePreview(ctx, input))) !== 'string') preview.push(label);
    const leave = await ask((ctx) => readLeaveRequest(ctx, { id: one.leave }));
    if (typeof leave !== 'string') request.push(label);
    const f = await ask((ctx) => readPersonFigures(ctx, { employeeId: one.employeeId }, NOW));
    if (typeof f !== 'string') figures[label] = Object.keys(f).sort();
  }
  const day = await ask((ctx) =>
    readAttendanceDayCounts(ctx, { entityId: asked, date: '2043-03-05' }, NOW),
  );
  const staff = await ask((ctx) =>
    listStaff(ctx, { view: 'here', q: `${TAG} ${w.role}`, limit: 100 }, NOW),
  );
  const missing = await ask((ctx) =>
    listStaff(ctx, { view: 'missing', q: `${TAG} ${w.role}`, limit: 100 }, NOW),
  );
  const payees = await ask((ctx) =>
    listIncentivePayees(ctx, {
      entityId: asked,
      month: MONTH,
      kind: 'person',
      q: `${TAG} ${w.role}`,
    }),
  );
  const summary = await ask((ctx) =>
    readIncentiveMonthSummary(ctx, { entityId: asked, month: MONTH }),
  );
  const sheet = await ask((ctx) =>
    checkSalarySheetMonth(ctx, { entityId: asked, month: '2026-01' }, NOW),
  );
  const inAsked = (labels: Label[]) => labels.filter((l) => here.includes(l));
  return {
    preview,
    request,
    away: seen(away, (a) =>
      among(
        a.people.map((p) => p.employeeId),
        'employeeId',
      ),
    ),
    wholeCompany: typeof away === 'string' ? away : away.wholeCompany,
    queue: seen(queue, (ids) => among(ids, 'employeeId')),
    decide,
    photo,
    counts: typeof day === 'string' ? day : day.people >= 1 ? 'counted' : 'nobody',
    staff: seen(staff, (s) =>
      inAsked(
        among(
          s.rows.map((r) => r.id),
          'employeeId',
        ),
      ),
    ),
    today: seen(staff, (s) =>
      inAsked(
        among(
          s.rows.filter((r) => 'today' in r).map((r) => r.id),
          'employeeId',
        ),
      ),
    ),
    missing: seen(missing, (s) =>
      inAsked(
        among(
          s.rows.map((r) => r.id),
          'employeeId',
        ),
      ),
    ),
    figures,
    payees: seen(payees, (p) =>
      among(
        p.rows.map((r) => r.id),
        'userId',
      ),
    ),
    summary: typeof summary === 'string' ? summary : 'read',
    sheetNames: typeof sheet === 'string' ? sheet : 'read',
  };
}

const all: Label[] = ['self', 'managed', 'unmanaged'];
const NONE = 'forbidden';

/** What nobody without a grant beyond their own gets: themselves. */
const ownOnly = {
  preview: ['self'],
  request: ['self'],
  away: NONE,
  wholeCompany: NONE,
  queue: NONE,
  decide: [],
  photo: [],
  counts: NONE,
  staff: ['self'],
  today: [],
  missing: NONE,
  figures: { self: ['attendance', 'incentives'] },
  payees: NONE,
  summary: NONE,
  sheetNames: NONE,
};

const everything = {
  preview: all,
  request: all,
  away: all,
  wholeCompany: true,
  queue: ['managed', 'unmanaged'],
  decide: ['managed', 'unmanaged'],
  photo: ['managed', 'unmanaged'],
  counts: 'counted',
  staff: all,
  today: all,
  missing: all,
  figures: Object.fromEntries(all.map((l) => [l, ['attendance', 'incentives', 'missing']])),
  payees: all,
  summary: 'read',
  sheetNames: 'read',
};

/** In their own company: what each role reads of themselves, their team and the rest. */
const IN_OWN: Record<StaffRoleKey, Record<string, unknown>> = {
  executive: everything,
  hr_admin: everything,
  general_manager: {
    ...ownOnly,
    request: all,
    away: all,
    wholeCompany: true,
    queue: ['managed'],
    decide: ['managed'],
    counts: 'counted',
    staff: all,
    today: all,
    figures: {
      self: ['attendance', 'incentives'],
      managed: ['attendance'],
      unmanaged: ['attendance'],
    },
  },
  sales_team_lead: {
    ...ownOnly,
    request: ['self', 'managed'],
    away: ['self', 'managed'],
    wholeCompany: false,
    queue: ['managed'],
    decide: ['managed'],
    counts: 'counted',
    staff: ['self', 'managed'],
    today: ['self', 'managed'],
    figures: { self: ['attendance', 'incentives'], managed: ['attendance'] },
  },
  // Reads the company's attendance and decides for their team, but reads no staff record or leave.
  project_manager: {
    ...ownOnly,
    queue: ['managed'],
    decide: ['managed'],
    counts: 'counted',
    today: ['self'],
  },
  accounts: { ...ownOnly, sheetNames: 'read' },
  tele_caller_cc: ownOnly,
  tele_caller_lc: ownOnly,
  store_manager: ownOnly,
  inventory_manager: ownOnly,
  field_engineer: ownOnly,
};

/** In a company where they manage nobody and are on no staff list. */
const there: Label[] = ['elsewhere'];
const nobodyThere = { ...ownOnly, preview: [], request: [], staff: [], figures: {} };
const companyThere = {
  ...nobodyThere,
  request: there,
  away: there,
  wholeCompany: true,
  queue: [],
  counts: 'counted',
  staff: there,
  today: there,
  figures: { elsewhere: ['attendance'] },
};
const everythingThere = {
  ...everything,
  preview: there,
  request: there,
  away: there,
  queue: there,
  decide: there,
  photo: there,
  staff: there,
  today: there,
  missing: there,
  figures: { elsewhere: ['attendance', 'incentives', 'missing'] },
  payees: there,
};
const IN_OTHER: Record<StaffRoleKey, Record<string, unknown>> = {
  executive: everythingThere,
  hr_admin: everythingThere,
  general_manager: companyThere,
  sales_team_lead: { ...nobodyThere, away: [], wholeCompany: false, queue: [], counts: 'nobody' },
  project_manager: { ...nobodyThere, queue: [], counts: 'counted' },
  accounts: { ...nobodyThere, sheetNames: 'read' },
  tele_caller_cc: nobodyThere,
  tele_caller_lc: nobodyThere,
  store_manager: nobodyThere,
  inventory_manager: nobodyThere,
  field_engineer: nobodyThere,
};

/** Asked about a company outside the request: nothing, whatever the role. */
const OUTSIDE = {
  preview: [],
  request: [],
  away: NONE,
  wholeCompany: NONE,
  queue: NONE,
  decide: [],
  photo: [],
  counts: NONE,
  staff: [],
  today: [],
  figures: {},
  payees: NONE,
  summary: NONE,
  sheetNames: NONE,
};

describe.each(SWEEP_POOLS)('the reads by role and company on %s', (pool) => {
  it.each(STAFF_ROLE_KEYS)('%s: their own company, another, and both at once', async (role) => {
    const w = worlds.get(role);
    if (w === undefined) throw new Error(role);
    const as = (entityIds: number[]) => createTestPrincipal(role, entityIds, { id: w.callerId });
    const [own, other, both] = [await as([OWN]), await as([OTHER]), await as([OWN, OTHER])];

    expect(await readsOf(own, pool, w, OWN)).toEqual(IN_OWN[role]);
    expect(await readsOf(other, pool, w, OTHER)).toEqual(IN_OTHER[role]);
    // Both at once answer of each company what it answers alone.
    expect(await readsOf(both, pool, w, OWN)).toEqual(IN_OWN[role]);
    expect(await readsOf(both, pool, w, OTHER)).toEqual(IN_OTHER[role]);
    // A company outside the request answers nothing of its people.
    expect(await readsOf(own, pool, w, OTHER)).toMatchObject(OUTSIDE);
    expect(await readsOf(other, pool, w, OWN)).toMatchObject(OUTSIDE);

    const anyLine = (p: Principal) => asPrincipalOn(p, pool, (ctx) => readOwnIncentiveLines(ctx));
    expect(await anyLine(own)).toEqual({ any: true });
    expect(await anyLine(other)).toEqual({ any: false });
    expect(await anyLine(both)).toEqual({ any: true });
  });
});
