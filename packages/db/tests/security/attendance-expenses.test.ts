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
  testTag,
  withoutContext,
} from '../../src/testing/index';

afterAll(closeDb);

/**
 * F4 (docs/03-roadmap-appendix/phase4.md §8.5, SECURITY §3.2 and §8): the rules the database holds
 * whatever writes, beside the role × company matrix's reads. A check-in and a claim are their
 * person's own, on both pools; HR reads the check-ins and their selfies, the Executive the
 * claims; a check-in is never changed; a claim is changed by its person only while a draft, and
 * submitted only with a receipt on every line and its total the sum of its lines. The people and
 * rows are this file's own, in company 2.
 */

const E = 2;
const SHA = 'a'.repeat(64);

let hr: Principal;
let executive: Principal;
let gm: Principal;
let caller: Principal;
let other: Principal;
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

/** A file of `purpose` uploaded by `by`, as the migrator, `ready` unless said otherwise. */
async function upload(purpose: string, by: string, status = 'ready'): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                sha256, status, created_by)
             values (${id}, ${E}, ${purpose}, 'security', ${`security/${id}`}, 'photo.jpg',
                     'image/jpeg', 1, ${SHA}, ${status}, ${by})`,
  );
  return id;
}

/** A check-in of `p` for `employeeId`, straight through the table. */
function insertEvent(p: Principal, employeeId: string, selfie: string, id = newId()) {
  return asPrincipal(p, ({ tx }) =>
    tx.execute(sql`insert into attendance_events (id, entity_id, employee_id, type, occurred_at,
                     lat, lng, accuracy_m, distance_m, within_geofence, needs_review,
                     selfie_file_id, created_by)
                   values (${id}, ${E}, ${employeeId}, 'office_in', now(), 28.0229, 73.3119, 10,
                           null, false, true, ${selfie}, ${p.id})`),
  );
}

/** A draft claim of `p` for `employeeId`, straight through the table. */
function insertClaim(p: Principal, employeeId: string, id = newId(), state = 'draft') {
  return asPrincipal(p, ({ tx }) =>
    tx.execute(sql`insert into expense_claims (id, entity_id, employee_id, state, total,
                     submitted_at, created_by)
                   values (${id}, ${E}, ${employeeId}, ${state}, 0,
                           ${state === 'draft' ? sql`null` : sql`now()`}, ${p.id})`),
  );
}

function insertLine(p: Principal, claimId: string, receipt: string | null, amount = '120.00') {
  return asPrincipal(p, ({ tx }) =>
    tx.execute(sql`insert into expense_lines (id, entity_id, claim_id, category, spent_on, amount,
                     description, receipt_file_id, created_by)
                   values (${newId()}, ${E}, ${claimId}, 'fuel', '2032-01-05', ${amount},
                           'security fuel', ${receipt}, ${p.id})`),
  );
}

function submit(p: Principal, claimId: string, total: string) {
  return asPrincipal(p, ({ tx }) =>
    tx.execute(sql`update expense_claims
                      set state = 'submitted', submitted_at = now(), total = ${total},
                          updated_by = ${p.id}
                    where id = ${claimId} returning id`),
  );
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

let callerEvent: string;
let otherEvent: string;
let callerSelfie: string;
let otherSelfie: string;
let callerClaim: string;
let otherClaim: string;

beforeAll(async () => {
  hr = await person('hr_admin');
  executive = await person('executive');
  gm = await person('general_manager');
  caller = await person('tele_caller_cc');
  other = await person('tele_caller_lc');
  [callerEmployee, otherEmployee] = [newId(), newId()];
  await asMigrator(
    (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, created_by) values
      (${callerEmployee}, ${E}, ${caller.id}, 'security caller', '2030-01-01', ${hr.id}),
      (${otherEmployee}, ${E}, ${other.id}, 'security other', '2030-01-01', ${hr.id})`,
  );
  callerSelfie = await upload('attendance_selfie', caller.id);
  otherSelfie = await upload('attendance_selfie', other.id);
  [callerEvent, otherEvent] = [newId(), newId()];
  await insertEvent(caller, callerEmployee, callerSelfie, callerEvent);
  await insertEvent(other, otherEmployee, otherSelfie, otherEvent);
  [callerClaim, otherClaim] = [newId(), newId()];
  await insertClaim(caller, callerEmployee, callerClaim);
  await insertClaim(other, otherEmployee, otherClaim);
});

describe('F4 reads', () => {
  it('fail closed with no request context', async () => {
    for (const table of [
      'attendance_sites',
      'attendance_events',
      'expense_claims',
      'expense_lines',
    ]) {
      const rows = await withoutContext<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)}`,
      );
      expect({ table, n: rows[0]?.n }).toEqual({ table, n: 0 });
    }
  });

  it('a person reads only their own check-ins and claims, on both pools', async () => {
    for (const reader of [false, true]) {
      expect(await visible(caller, 'attendance_events', [callerEvent, otherEvent], reader)).toEqual(
        [callerEvent],
      );
      expect(await visible(caller, 'expense_claims', [callerClaim, otherClaim], reader)).toEqual([
        callerClaim,
      ]);
      // The GM manages nothing here: no wider claim reader; HR2's hr.attendance.read for the
      // company reads both check-ins.
      expect(await visible(gm, 'attendance_events', [callerEvent, otherEvent], reader)).toEqual(
        [callerEvent, otherEvent].sort(),
      );
      expect(await visible(gm, 'expense_claims', [callerClaim, otherClaim], reader)).toEqual([]);
    }
  });

  it('HR reads every check-in and no claim; the Executive reads both', async () => {
    const events = [callerEvent, otherEvent].sort();
    const claims = [callerClaim, otherClaim].sort();
    for (const reader of [false, true]) {
      expect(await visible(hr, 'attendance_events', events, reader)).toEqual(events);
      expect(await visible(hr, 'expense_claims', claims, reader)).toEqual([]);
      expect(await visible(executive, 'attendance_events', events, reader)).toEqual(events);
      expect(await visible(executive, 'expense_claims', claims, reader)).toEqual(claims);
    }
  });

  it('a selfie reaches the person who took it and HR, nobody else', async () => {
    const selfies = [callerSelfie, otherSelfie].sort();
    for (const reader of [false, true]) {
      expect(await visible(caller, 'files', selfies, reader)).toEqual([callerSelfie]);
      expect(await visible(hr, 'files', selfies, reader)).toEqual(selfies);
      expect(await visible(gm, 'files', selfies, reader)).toEqual([]);
    }
  });

  it('a receipt reaches the person who claims', async () => {
    const mine = await upload('expense_receipt', caller.id);
    const theirs = await upload('expense_receipt', other.id);
    expect(await visible(caller, 'files', [mine, theirs])).toEqual([mine]);
    expect(await visible(hr, 'files', [mine, theirs])).toEqual([]);
  });
});

describe('F4 check-in writes', () => {
  it('a person records only their own check-in, with their own completed selfie', async () => {
    expect((await failure(insertEvent(caller, otherEmployee, otherSelfie))).code).toBe('42501');
    expect((await failure(insertEvent(caller, callerEmployee, otherSelfie))).code).toBe('42501');
    const pending = await upload('attendance_selfie', caller.id, 'pending');
    expect((await failure(insertEvent(caller, callerEmployee, pending))).code).toBe('42501');
    const receipt = await upload('expense_receipt', caller.id);
    expect((await failure(insertEvent(caller, callerEmployee, receipt))).code).toBe('42501');
    // HR records nobody's check-in for them.
    expect((await failure(insertEvent(hr, callerEmployee, callerSelfie))).code).toBe('42501');
    await expect(
      insertEvent(caller, callerEmployee, await upload('attendance_selfie', caller.id)),
    ).resolves.toBeDefined();
  });

  it('one check-in per selfie', async () => {
    expect((await failure(insertEvent(caller, callerEmployee, callerSelfie))).code).toBe('23505');
  });

  it('a check-in outside the geofence is always marked for review', async () => {
    const selfie = await upload('attendance_selfie', caller.id);
    const outsideUnmarked = asPrincipal(caller, ({ tx }) =>
      tx.execute(sql`insert into attendance_events (id, entity_id, employee_id, type, occurred_at,
                       lat, lng, accuracy_m, distance_m, within_geofence, needs_review,
                       selfie_file_id, created_by)
                     values (${newId()}, ${E}, ${callerEmployee}, 'office_in', now(), 28, 73, 10,
                             900, false, false, ${selfie}, ${caller.id})`),
    );
    expect((await failure(outsideUnmarked)).code).toBe('23514');
  });

  it('keeps a place whole or not at all, and measures nothing without one', async () => {
    const insert = async (geo: { lat?: number; lng?: number; accuracy?: number; m?: number }) => {
      const selfie = await upload('attendance_selfie', caller.id);
      return asPrincipal(caller, ({ tx }) =>
        tx.execute(sql`insert into attendance_events (id, entity_id, employee_id, type, occurred_at,
                         lat, lng, accuracy_m, distance_m, within_geofence, needs_review,
                         selfie_file_id, created_by)
                       values (${newId()}, ${E}, ${callerEmployee}, 'office_in', now(),
                               ${geo.lat ?? null}, ${geo.lng ?? null}, ${geo.accuracy ?? null},
                               ${geo.m ?? null}, false, true, ${selfie}, ${caller.id})`),
      );
    };
    await expect(insert({})).resolves.toBeDefined();
    for (const part of [
      { lat: 28 },
      { lat: 28, lng: 73 },
      { accuracy: 10 },
      { lng: 73, accuracy: 10 },
      // No place, yet a distance.
      { m: 40 },
    ]) {
      expect((await failure(insert(part))).code, JSON.stringify(part)).toBe('23514');
    }
  });

  it('is never changed or removed, by its person or HR', async () => {
    for (const p of [caller, hr]) {
      expect(
        (
          await failure(
            asPrincipal(p, ({ tx }) =>
              tx.execute(sql`update attendance_events set needs_review = false
                              where id = ${callerEvent}`),
            ),
          )
        ).code,
      ).toBe('42501');
      expect(
        (
          await failure(
            asPrincipal(p, ({ tx }) =>
              tx.execute(sql`delete from attendance_events where id = ${callerEvent}`),
            ),
          )
        ).code,
      ).toBe('42501');
    }
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from attendance_events
                                 where id = ${callerEvent}`,
    );
    expect(row?.n).toBe(1);
  });

  it('only HR keeps the offices', async () => {
    const add = (p: Principal) =>
      asPrincipal(p, ({ tx }) =>
        tx.execute(sql`insert into attendance_sites (id, entity_id, name, kind, lat, lng, radius_m,
                         created_by)
                       values (${newId()}, ${E}, ${`security office ${testTag(6)}`},
                               'office', 28.0229, 73.3119, 200, ${p.id})`),
      );
    expect((await failure(add(gm))).code).toBe('42501');
    expect((await failure(add(caller))).code).toBe('42501');
    await expect(add(hr)).resolves.toBeDefined();
  });
});

describe('F4 claim writes', () => {
  it('a person makes only their own claim, and only as a draft', async () => {
    expect((await failure(insertClaim(caller, otherEmployee))).code).toBe('42501');
    expect((await failure(insertClaim(caller, callerEmployee, newId(), 'submitted'))).code).toBe(
      '42501',
    );
    expect((await failure(insertClaim(executive, callerEmployee))).code).toBe('42501');
  });

  it('a line is written by the claim’s person, with their own completed receipt', async () => {
    const claim = newId();
    await insertClaim(caller, callerEmployee, claim);
    const theirs = await upload('expense_receipt', other.id);
    expect((await failure(insertLine(other, claim, null))).code).toBe('42501');
    expect((await failure(insertLine(caller, claim, theirs))).code).toBe('42501');
    const pending = await upload('expense_receipt', caller.id, 'pending');
    expect((await failure(insertLine(caller, claim, pending))).code).toBe('42501');
    await expect(insertLine(caller, claim, null)).resolves.toBeDefined();
  });

  it('is submitted only with a receipt on every line and its total the sum of its lines', async () => {
    const claim = newId();
    await insertClaim(caller, callerEmployee, claim);
    // No line at all.
    expect((await failure(submit(caller, claim, '0.00'))).code).toBe('23514');
    await insertLine(caller, claim, null, '120.00');
    expect((await failure(submit(caller, claim, '120.00'))).code).toBe('23514');
    await asPrincipal(caller, async ({ tx }) => {
      await tx.execute(sql`delete from expense_lines where claim_id = ${claim}`);
    });
    await insertLine(caller, claim, await upload('expense_receipt', caller.id), '120.00');
    expect((await failure(submit(caller, claim, '100.00'))).code).toBe('23514');
    expect((await submit(caller, claim, '120.00')) as unknown as unknown[]).toHaveLength(1);
  });

  it('once submitted, neither the claim nor its lines change, and it never goes back', async () => {
    const claim = newId();
    await insertClaim(caller, callerEmployee, claim);
    await insertLine(caller, claim, await upload('expense_receipt', caller.id), '80.00');
    await submit(caller, claim, '80.00');
    const changed = await asPrincipal(caller, async ({ tx }) => [
      await tx.execute(sql`update expense_claims set state = 'draft', submitted_at = null,
                             updated_by = ${caller.id} where id = ${claim} returning id`),
      await tx.execute(sql`update expense_lines set amount = 1 where claim_id = ${claim}
                           returning id`),
      await tx.execute(sql`delete from expense_lines where claim_id = ${claim} returning id`),
    ]);
    expect(changed.map((r) => (r as unknown as unknown[]).length)).toEqual([0, 0, 0]);
    expect((await failure(insertLine(caller, claim, null))).code).toBe('42501');
  });

  it('nobody else changes a person’s draft, the Executive included', async () => {
    const changed = await asPrincipal(executive, async ({ tx }) =>
      tx.execute(sql`update expense_claims set total = 1, updated_by = ${executive.id}
                      where id = ${callerClaim} returning id`),
    );
    expect(changed as unknown as unknown[]).toHaveLength(0);
  });
});
