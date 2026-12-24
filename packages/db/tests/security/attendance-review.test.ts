import { newId, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequestContext } from '../../src/context';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

/**
 * HR2 (docs/03-roadmap-appendix/phase5.md §7.4, SECURITY §3.2): what the database holds whatever
 * writes, beside the role × company matrix's reads. A person reads only their own days, requests
 * and reviews, on both pools; a team lead their team; the GM and the Project Manager their company,
 * the Project Manager never through employees. A request or a review is decided only by a decider
 * in scope (HR and the Executive for anyone, anyone else for the people they manage), never on
 * one's own day or check-in, or on a request one asked for; nothing changes after a final state.
 * The roster and leave definers answer only the people the caller's grant covers; the selfie
 * reaches no team lead, GM or Project Manager. The people and rows are this file's own, in
 * company 2 (company 1 is the wrong one).
 */

const E = 2;
const OTHER = 1;
const SHA = 'e'.repeat(64);

interface Person {
  p: Principal;
  employee: string;
}

let hr: Person;
let gm: Person;
let pm: Person;
let pmReport: Person;
let lead: Person;
let asker: Person;
let stranger: Person;
let otherHr: Principal;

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

async function person(
  role: Parameters<typeof createTestPrincipal>[0],
  manager: string | null = null,
): Promise<Person> {
  const user = await createTestUser([{ entityId: E, roleKey: role }], { name: `hr2 ${role}` });
  const employee = newId();
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, phone, joined_on, manager_id,
                                    created_by)
             values (${employee}, ${E}, ${user.id}, ${`hr2 security ${role} ${employee.slice(-4)}`},
                     '+919800000001', '2030-01-01', ${manager}, ${user.id})`,
  );
  return { p: await createTestPrincipal(role, [E], { id: user.id }), employee };
}

/** A check-in of `who`, outside the geofence and marked for review unless said, as the migrator. */
async function checkIn(
  who: Person,
  needsReview = true,
): Promise<{ event: string; selfie: string }> {
  const [event, selfie] = [newId(), newId()];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                  sha256, status, created_by)
               values (${selfie}, ${E}, 'attendance_selfie', 'security', ${`hr2/${selfie}`},
                       'photo.jpg', 'image/jpeg', 1, ${SHA}, 'ready', ${who.p.id})`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                 lng, accuracy_m, distance_m, within_geofence, needs_review, selfie_file_id,
                 created_by)
               values (${event}, ${E}, ${who.employee}, 'office_in', '2031-03-03 04:00:00+00',
                       28.0229, 73.3119, 10, ${needsReview ? 900 : 5}, ${!needsReview},
                       ${needsReview}, ${selfie}, ${who.p.id})`;
    }),
  );
  return { event, selfie };
}

/** A request to correct a day, as the migrator, asked by `by` (the person unless said). */
async function regularisation(who: Person, onDate: string, by = who.p.id): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at, reason,
                                          requested_by)
             values (${id}, ${E}, ${who.employee}, ${onDate},
                     ${`${onDate} 04:00:00+00`}, 'hr2 forgot', ${by})`,
  );
  return id;
}

async function visible(
  p: Principal,
  table: string,
  ids: string[],
  reader = false,
): Promise<string[]> {
  return withRequestContext(
    p,
    {},
    async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select id::text as id from ${sql.identifier(table)}
             where id::text = any(string_to_array(${ids.join(',')}, ','))`,
      )) as unknown as { id: string }[];
      return rows.map((r) => r.id).sort();
    },
    { reader },
  );
}

/** A hand-written decision on a request as `p`: the ids it changed. */
function decide(p: Principal, id: string, state: string, note: string | null = null) {
  return asPrincipal(p, async ({ tx }) => {
    const rows = (await tx.execute(sql`
      update regularisations
         set state = ${state}, decided_by = ${p.id}, decided_at = now(),
             decision_note = ${note}, updated_by = ${p.id}
       where id = ${id} returning id`)) as unknown as { id: string }[];
    return rows.map((r) => r.id);
  });
}

/** A hand-written decision on a check-in as `p`. */
function review(p: Principal, event: string, decision = 'accepted', note: string | null = null) {
  return asPrincipal(p, ({ tx }) =>
    tx.execute(sql`insert into attendance_event_reviews (id, entity_id, event_id, decision, note,
                     decided_by)
                   values (${newId()}, ${E}, ${event}, ${decision}, ${note}, ${p.id})`),
  );
}

const sorted = (...ids: string[]) => [...ids].sort();

let askerIn: { event: string; selfie: string };
let strangerIn: { event: string; selfie: string };
let leadIn: { event: string; selfie: string };
let reportIn: { event: string; selfie: string };
let askerFix: string;
let strangerFix: string;
let reportFix: string;

beforeAll(async () => {
  hr = await person('hr_admin');
  gm = await person('general_manager');
  pm = await person('project_manager');
  pmReport = await person('field_engineer', pm.employee);
  lead = await person('sales_team_lead');
  asker = await person('tele_caller_cc', lead.employee);
  stranger = await person('tele_caller_lc');
  const otherUser = await createTestUser([{ entityId: OTHER, roleKey: 'hr_admin' }]);
  otherHr = await createTestPrincipal('hr_admin', [OTHER], { id: otherUser.id });
  askerIn = await checkIn(asker);
  strangerIn = await checkIn(stranger);
  leadIn = await checkIn(lead);
  reportIn = await checkIn(pmReport);
  askerFix = await regularisation(asker, '2031-03-04');
  strangerFix = await regularisation(stranger, '2031-03-04');
  reportFix = await regularisation(pmReport, '2031-03-04');
});

describe('HR2 reads', () => {
  it('fail closed with no request context', async () => {
    for (const table of ['regularisations', 'attendance_event_reviews']) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: rows[0]?.n }).toEqual({ table, n: 0 });
    }
  });

  it('a person reads only their own check-ins and requests, on both pools', async () => {
    const events = [askerIn.event, strangerIn.event, leadIn.event, reportIn.event];
    const fixes = [askerFix, strangerFix, reportFix];
    for (const reader of [false, true]) {
      expect(await visible(asker.p, 'attendance_events', events, reader)).toEqual([askerIn.event]);
      expect(await visible(asker.p, 'regularisations', fixes, reader)).toEqual([askerFix]);
      expect(await visible(stranger.p, 'regularisations', fixes, reader)).toEqual([strangerFix]);
    }
  });

  it('a team lead reads only their team, with their own', async () => {
    const events = [askerIn.event, strangerIn.event, leadIn.event, reportIn.event];
    for (const reader of [false, true]) {
      expect(await visible(lead.p, 'attendance_events', events, reader)).toEqual(
        sorted(askerIn.event, leadIn.event),
      );
      expect(
        await visible(lead.p, 'regularisations', [askerFix, strangerFix, reportFix], reader),
      ).toEqual([askerFix]);
    }
  });

  it('the GM and the Project Manager read the company, the Project Manager never through employees', async () => {
    const events = sorted(askerIn.event, strangerIn.event, leadIn.event, reportIn.event);
    const fixes = sorted(askerFix, strangerFix, reportFix);
    for (const reader of [false, true]) {
      for (const p of [gm.p, pm.p, hr.p]) {
        expect(await visible(p, 'attendance_events', events, reader)).toEqual(events);
        expect(await visible(p, 'regularisations', fixes, reader)).toEqual(fixes);
      }
      const people = [asker.employee, stranger.employee, pmReport.employee, pm.employee];
      expect(await visible(pm.p, 'employees', people, reader)).toEqual([pm.employee]);
      expect(await visible(otherHr, 'regularisations', fixes, reader)).toEqual([]);
      expect(await visible(otherHr, 'attendance_events', events, reader)).toEqual([]);
    }
  });

  it('the selfie reaches no team lead, GM or Project Manager', async () => {
    const selfies = [askerIn.selfie, strangerIn.selfie, reportIn.selfie];
    for (const reader of [false, true]) {
      for (const p of [lead.p, gm.p, pm.p]) {
        expect(await visible(p, 'files', selfies, reader)).toEqual([]);
      }
      expect(await visible(hr.p, 'files', selfies, reader)).toEqual(sorted(...selfies));
      expect(await visible(asker.p, 'files', selfies, reader)).toEqual([askerIn.selfie]);
    }
  });
});

describe('HR2 definers', () => {
  async function roster(p: Principal, entityId = E, reader = false): Promise<string[]> {
    return withRequestContext(
      p,
      {},
      async ({ tx }) => {
        // To its end, 200 at a time: earlier runs' people stand before this run's.
        const rows: Record<string, unknown>[] = [];
        for (let more = true; more;) {
          const last = rows.at(-1);
          const page = (await tx.execute(
            sql`select * from app.attendance_roster(${entityId}::smallint, ${last?.name ?? null},
                                                    ${last?.id ?? null}::uuid, 200)`,
          )) as unknown as Record<string, unknown>[];
          rows.push(...page);
          more = page.length === 200;
        }
        for (const row of rows) {
          expect(Object.keys(row).sort()).toEqual(
            ['active', 'id', 'joined_on', 'left_on', 'name', 'shift_id'].sort(),
          );
        }
        const ours = [hr, gm, pm, pmReport, lead, asker, stranger].map((x) => x.employee);
        return rows
          .map((r) => r.id as string)
          .filter((id) => ours.includes(id))
          .sort();
      },
      { reader },
    );
  }

  it('the roster answers only the people the caller’s grant covers, never a phone', async () => {
    const everyone = sorted(
      ...[hr, gm, pm, pmReport, lead, asker, stranger].map((x) => x.employee),
    );
    for (const reader of [false, true]) {
      expect(await roster(lead.p, E, reader)).toEqual(sorted(lead.employee, asker.employee));
      expect(await roster(pm.p, E, reader)).toEqual(everyone);
      expect(await roster(gm.p, E, reader)).toEqual(everyone);
      expect(await roster(hr.p, E, reader)).toEqual(everyone);
      expect(await roster(asker.p, E, reader)).toEqual([]);
      expect(await roster(otherHr, E, reader)).toEqual([]);
      // A company outside the request answers nothing, whatever the grant.
      expect(await roster(hr.p, OTHER, reader)).toEqual([]);
    }
  });

  it('the roster pages by name and id', async () => {
    const first = await asPrincipal(
      hr.p,
      async ({ tx }) =>
        (await tx.execute(
          sql`select id, name from app.attendance_roster(${E}::smallint, null, null, 2)`,
        )) as unknown as { id: string; name: string }[],
    );
    expect(first).toHaveLength(2);
    const last = first[1] as { id: string; name: string };
    const next = await asPrincipal(
      hr.p,
      async ({ tx }) =>
        (await tx.execute(
          sql`select id, name from app.attendance_roster(${E}::smallint, ${last.name}, ${last.id}::uuid, 2)`,
        )) as unknown as { id: string; name: string }[],
    );
    expect(next.map((r) => r.id)).not.toContain(last.id);
    expect(next.map((r) => r.id)).not.toContain(first[0]?.id);
  });

  it('the leave definer answers only the dates of the people the caller’s grant covers', async () => {
    const type = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward,
                   is_paid, created_by)
                 values (${type}, ${E}, ${`hr2 leave ${type.slice(-6)}`}, 12, false, true,
                         ${hr.p.id})`;
        for (const who of [asker, stranger]) {
          await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                     to_date, days, note, state, requested_by, decided_by, decided_at)
                   values (${newId()}, ${E}, ${who.employee}, ${type}, '2031-04-01', '2031-04-02',
                           2, 'hr2 private note', 'approved', ${who.p.id}, ${hr.p.id}, now())`;
        }
      }),
    );
    async function leave(p: Principal, reader = false): Promise<string[]> {
      return withRequestContext(
        p,
        {},
        async ({ tx }) => {
          const rows = (await tx.execute(sql`
            select * from app.attendance_leave_days(
              array[${asker.employee}::uuid, ${stranger.employee}::uuid],
              '2031-03-01'::date, '2031-04-01'::date)`)) as unknown as Record<string, unknown>[];
          for (const row of rows) {
            expect(Object.keys(row).sort()).toEqual(['employee_id', 'from_date', 'to_date']);
          }
          return rows.map((r) => r.employee_id as string).sort();
        },
        { reader },
      );
    }
    for (const reader of [false, true]) {
      expect(await leave(lead.p, reader)).toEqual([asker.employee]);
      expect(await leave(asker.p, reader)).toEqual([asker.employee]);
      expect(await leave(pm.p, reader)).toEqual(sorted(asker.employee, stranger.employee));
      expect(await leave(otherHr, reader)).toEqual([]);
      expect(await leave(pmReport.p, reader)).toEqual([]);
    }
  });

  it('a person’s facts answer only within the caller’s grant', async () => {
    async function facts(p: Principal, employee: string): Promise<number> {
      return asPrincipal(p, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select * from app.attendance_person(${employee}::uuid)`,
        )) as unknown as Record<string, unknown>[];
        for (const row of rows) expect(row).not.toHaveProperty('phone');
        return rows.length;
      });
    }
    expect(await facts(lead.p, asker.employee)).toBe(1);
    expect(await facts(lead.p, stranger.employee)).toBe(0);
    expect(await facts(asker.p, asker.employee)).toBe(1);
    expect(await facts(asker.p, stranger.employee)).toBe(0);
    expect(await facts(pm.p, stranger.employee)).toBe(1);
    expect(await facts(otherHr, stranger.employee)).toBe(0);
  });
});

describe("HR2 the lists' people", () => {
  it("answers only the people the caller's grant covers, with their names and never a phone", async () => {
    async function people(p: Principal, reader = false): Promise<string[]> {
      return withRequestContext(
        p,
        {},
        async ({ tx }) => {
          const rows = (await tx.execute(sql`
            select * from app.attendance_people(
              array[${asker.employee}::uuid, ${stranger.employee}::uuid, ${lead.employee}::uuid])`)) as unknown as Record<
            string,
            unknown
          >[];
          for (const row of rows) {
            expect(row).not.toHaveProperty('phone');
            expect(typeof row.name).toBe('string');
          }
          return rows.map((r) => r.id as string).sort();
        },
        { reader },
      );
    }
    for (const reader of [false, true]) {
      expect(await people(lead.p, reader)).toEqual(sorted(asker.employee, lead.employee));
      expect(await people(asker.p, reader)).toEqual([asker.employee]);
      expect(await people(pm.p, reader)).toEqual(
        sorted(asker.employee, stranger.employee, lead.employee),
      );
      expect(await people(otherHr, reader)).toEqual([]);
    }
  });
});

describe('HR2 decisions, written by hand as app_user', () => {
  it('nobody decides their own day, or a request they asked for', async () => {
    const leadOwn = await regularisation(lead, '2031-03-05');
    expect((await failure(decide(lead.p, leadOwn, 'approved'))).message).toMatch(
      /nobody decides their own day/,
    );
    const forAsker = await regularisation(asker, '2031-03-06', hr.p.id);
    expect((await failure(decide(hr.p, forAsker, 'approved'))).message).toMatch(
      /nobody decides a request they asked for/,
    );
    // Someone else in scope decides it.
    expect(await decide(lead.p, forAsker, 'approved')).toEqual([forAsker]);
  });

  it('a team lead decides only for the people they manage', async () => {
    const fix = await regularisation(stranger, '2031-03-07');
    expect(await decide(lead.p, fix, 'approved')).toEqual([]);
    const mine = await regularisation(asker, '2031-03-07');
    expect(await decide(lead.p, mine, 'rejected', 'hr2 not so')).toEqual([mine]);
  });

  it('the GM and the Project Manager decide only for their own team', async () => {
    const fix = await regularisation(stranger, '2031-03-08');
    expect(await decide(gm.p, fix, 'approved')).toEqual([]);
    expect(await decide(pm.p, fix, 'approved')).toEqual([]);
    const report = await regularisation(pmReport, '2031-03-08');
    expect(await decide(pm.p, report, 'approved')).toEqual([report]);
  });

  it('another company’s decider changes nothing', async () => {
    const fix = await regularisation(asker, '2031-03-09');
    expect(await decide(otherHr, fix, 'approved')).toEqual([]);
    expect(await decide(hr.p, fix, 'approved')).toEqual([fix]);
  });

  it('only the person who asked cancels, nothing changes after a final state, and each stamp only in its step', async () => {
    const forAsker = await regularisation(asker, '2031-03-10', hr.p.id);
    expect(await decide(asker.p, forAsker, 'cancelled')).toEqual([]);
    expect(await decide(hr.p, forAsker, 'cancelled')).toEqual([forAsker]);
    expect((await failure(decide(hr.p, forAsker, 'requested'))).message).toMatch(/already decided/);
    const own = await regularisation(asker, '2031-03-11');
    expect((await failure(decide(lead.p, own, 'approved', 'hr2 a note'))).message).toMatch(
      /regularisations_rejected_check/,
    );
    expect((await failure(decide(lead.p, own, 'rejected'))).message).toMatch(
      /regularisations_rejected_check/,
    );
    const stamp = await failure(
      asPrincipal(lead.p, ({ tx }) =>
        tx.execute(sql`update regularisations set decision_note = 'hr2 sneaky', updated_by = ${lead.p.id}
                        where id = ${own}`),
      ),
    );
    expect(stamp.message).toMatch(/changes its state/);
    const decidedAs = await failure(
      asPrincipal(lead.p, ({ tx }) =>
        tx.execute(sql`update regularisations
                          set state = 'approved', decided_by = ${hr.p.id}, decided_at = now(),
                              updated_by = ${lead.p.id}
                        where id = ${own}`),
      ),
    );
    expect(decidedAs.message).toMatch(/recorded as its maker/);
    // A request keeps its person, day, times and reason.
    const moved = await failure(
      asPrincipal(asker.p, ({ tx }) =>
        tx.execute(sql`update regularisations set on_date = '2031-03-12' where id = ${own}`),
      ),
    );
    expect(moved.code).toBe('42501');
  });

  it('a decision is never stamped ahead of the database clock', async () => {
    // The newest approved request of a day counts, by decided_at: one stamped ahead would count
    // for good over every later decision.
    const stampedAt = (p: Principal, id: string, state: string, ahead: string) =>
      asPrincipal(p, async ({ tx }) => {
        const rows = (await tx.execute(sql`
          update regularisations
             set state = ${state}, decided_by = ${p.id},
                 decided_at = now() + ${ahead}::interval, updated_by = ${p.id}
           where id = ${id} returning id`)) as unknown as { id: string }[];
        return rows.map((r) => r.id);
      });
    const fix = await regularisation(asker, '2031-03-16');
    expect((await failure(stampedAt(lead.p, fix, 'approved', '1 day'))).message).toMatch(
      /ahead of the clock/,
    );
    const asked = await regularisation(asker, '2031-03-17');
    expect((await failure(stampedAt(asker.p, asked, 'cancelled', '10 minutes'))).message).toMatch(
      /ahead of the clock/,
    );
    // The app's clock may run a little ahead of the database's.
    expect(await stampedAt(lead.p, fix, 'approved', '1 minute')).toEqual([fix]);
  });

  it('asks only for one’s own day, or as HR for anyone on the staff', async () => {
    const ask = (p: Principal, who: Person, onDate: string) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into regularisations (id, entity_id, employee_id, on_date,
                         check_in_at, reason, requested_by)
                       values (${newId()}, ${E}, ${who.employee}, ${onDate},
                               ${`${onDate} 04:00:00+00`}, 'hr2 asked', ${p.id})`),
      );
    await ask(asker.p, asker, '2031-03-13');
    expect((await failure(ask(asker.p, stranger, '2031-03-13'))).code).toBe('42501');
    expect((await failure(ask(lead.p, asker, '2031-03-14'))).code).toBe('42501');
    await ask(hr.p, stranger, '2031-03-14');
    expect((await failure(ask(otherHr, stranger, '2031-03-15'))).code).toBe('42501');
    // At most one waiting request per person and day.
    expect((await failure(ask(asker.p, asker, '2031-03-13'))).code).toBe('23505');
  });

  it('a check-in is reviewed only by a decider in scope, never one’s own, and only once', async () => {
    const lead2 = await checkIn(lead);
    expect((await failure(review(lead.p, lead2.event))).code).toBe('42501');
    const s = await checkIn(stranger);
    for (const p of [lead.p, gm.p, pm.p, otherHr, asker.p]) {
      expect((await failure(review(p, s.event))).code).toBe('42501');
    }
    const r = await checkIn(pmReport);
    await review(pm.p, r.event);
    const a = await checkIn(asker);
    await review(lead.p, a.event, 'rejected', 'hr2 not there');
    expect((await failure(review(hr.p, a.event))).code).toBe('23505');
    expect((await failure(review(hr.p, s.event, 'rejected'))).message).toMatch(
      /attendance_event_reviews_rejected_check/,
    );
    const inside = await checkIn(asker, false);
    expect((await failure(review(hr.p, inside.event))).message).toMatch(/marked for review/);
    // A decision is final.
    const changed = await failure(
      asPrincipal(hr.p, ({ tx }) =>
        tx.execute(sql`update attendance_event_reviews set decision = 'accepted'
                        where event_id = ${a.event}`),
      ),
    );
    expect(changed.code).toBe('42501');
  });
});
