import {
  AsReadChange,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AttendanceEventDto,
  type AttendanceSiteDto,
  type CheckInsToReviewDto,
  type CheckInToReviewDto,
  type ExpenseClaimDto,
  type Principal,
  type RoleKey,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  clearOf,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  createTestUser,
  INDIA_MIDNIGHT,
  inLetters,
  principalFor,
  testTag,
  tierId,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { failureOf, runCommand } from '../../src/command/run-command';
import {
  createExpenseClaim,
  submitExpenseClaim,
  updateExpenseClaim,
} from '../../src/commands/finance/expenses';
import {
  CHECK_IN_CLOCK_AHEAD_MS,
  checkIn,
  expireAttendanceSelfie,
  setAttendanceSite,
} from '../../src/commands/hr/attendance';
import { notifyEvent } from '../../src/commands/notifications/notify';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listCheckInsToReview, readMyAttendanceMonth } from '../../src/queries/hr/attendance';
import { readAttendanceDecision } from '../../src/queries/hr/attendance-to-decide';
import { SYNC_REGISTRY } from '../../src/sync/collections';
import { WORKSHOP_DEFAULTS } from '../../src/workshop-defaults';
import { asRead } from '../fixtures/as-read';

// F4 (docs/03-roadmap-appendix/phase4.md §8.5, PRD HR-01 and FIN-07): HR's offices, a person's
// check-ins measured against them or against a visit's site, and a person's expense claims made a
// draft, changed and submitted. The people, offices, project and rows are this file's own, in
// company 2 (company 1 is the wrong one). Places are synthetic points near Jaipur, far from any
// other file's.

const E = 2;
const OTHER = 1;
const SHA = 'b'.repeat(64);
/** An office of this file, and points 150 metres and 1.1 kilometres north of it. */
const OFFICE = { lat: 26.5, lng: 75.5 };
const NEAR = { lat: 26.50135, lng: 75.5, accuracyM: 12 };
const FAR = { lat: 26.51, lng: 75.5, accuracyM: 12 };

let hr: Principal;
let engineer: Principal;
let stranger: Principal;
let office: Principal;
let other: Principal;
let unlisted: Principal;
let executive: Principal;

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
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

async function person(role: RoleKey, name: string, employee = true): Promise<Principal> {
  const user = await createTestUser([{ entityId: E, roleKey: role }], { name });
  if (employee) {
    await asMigrator(
      (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
               values (${newId()}, ${E}, ${user.id}, ${name}, '2030-01-01', ${user.id})`,
    );
  }
  return createTestPrincipal(role, [E], { id: user.id });
}

/** A completed upload of `purpose` by `by`, as the migrator. */
async function upload(purpose: string, by: string, status = 'scanning'): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                sha256, status, created_by)
             values (${id}, ${E}, ${purpose}, 'test', ${`f4/${id}`}, 'photo.jpg', 'image/jpeg', 1,
                     ${SHA}, ${status}, ${by})`,
  );
  return id;
}

/** Waits until another connection waits on a lock `pid` holds (50 ms polls, at most 10 s). */
async function waitUntilOneWaitsOn(pid: number): Promise<void> {
  const deadline = Date.now() + 10_000;
  await asMigrator(async (m) => {
    for (;;) {
      const [row] = await m<{ waiting: number }[]>`
        select count(*)::int as waiting
          from pg_stat_activity
         where pid <> ${pid}
           and wait_event_type = 'Lock'
           and ${pid} = any (pg_blocking_pids(pid))`;
      if ((row?.waiting ?? 0) > 0) return;
      if (Date.now() > deadline) throw new Error('nothing waited on the first claim in 10 s');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}

/**
 * A confirmed order of a new customer with a site at `place`, its project, `engineer` on it; the
 * site is one with no map point for null, and is not on the project at all with `noSite`.
 */
async function projectAt(
  place: { lat: number; lng: number } | null,
  assignee: string,
  { noSite = false, entityId = E } = {},
) {
  const [account, site, order, project] = [newId(), newId(), newId(), newId()];
  const team = await createTestTeam(entityId, 'f4 team');
  const onProject = noSite ? null : site;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'f4 suite customer', ${hr.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${entityId}, ${hr.id}, ${team}, ${hr.id})`;
      await tx`insert into customer_sites (id, account_id, type, village, lat, lng, created_by)
        values (${site}, ${account}, 'borewell', 'f4 suite village', ${place?.lat ?? null},
                ${place?.lng ?? null}, ${hr.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                 tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${entityId}, ${`F4/SO/2098-99/${inLetters(order.slice(-6))}`}, '2098-99', ${account}, 'farm',
                ${onProject}, ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                now(), ${hr.id}, ${hr.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, created_by)
        values (${project}, ${entityId}, ${`F4/PRJ/2098-99/${inLetters(project.slice(-6))}`}, '2098-99', ${order},
                ${account}, ${onProject}, 'farmer_pumps', 'none', 'standard', ${hr.id})`;
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${entityId}, ${project}, ${assignee}, ${hr.id})`;
    }),
  );
  return { project, site };
}

/** Why a check-in waits, as HR reads it. */
const causeOf = async (id: string) => {
  const row = await asPrincipal(hr, (ctx) =>
    readAttendanceDecision(ctx, { entityId: E, kind: 'check_in', id }),
  );
  return row.kind === 'check_in' ? row.cause : undefined;
};

const checkInput = (
  selfieFileId: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id: newId(),
  entityId: E,
  type: 'office_in',
  at: new Date().toISOString(),
  geo: NEAR,
  selfieFileId,
  ...extra,
});

/** The audit rows of one aggregate, as the migrator reads them. */
async function auditOf(aggregateId: string) {
  return asMigrator(
    (m) => m<
      { command: string; outcome: string; input: unknown; before: unknown; after: unknown }[]
    >`
      select command, outcome, input_json as input, before_json as before, after_json as after
        from audit_logs
       where aggregate_id = ${aggregateId} order by created_at`,
  );
}

beforeAll(async () => {
  hr = await person('hr_admin', 'f4 hr', false);
  engineer = await person('field_engineer', 'f4 engineer');
  stranger = await person('field_engineer', 'f4 stranger');
  office = await person('accounts', 'f4 office');
  other = await person('tele_caller_lc', 'f4 other');
  unlisted = await person('tele_caller_cc', 'f4 unlisted', false);
  executive = await person('executive', 'f4 executive');
});

/** The jobs made here go again, with what was recorded at them: other suites list the company's. */
async function removeJobs(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const jobs = tx`select id from projects where project_no like 'F4/PRJ/2098-99/%'`;
      await tx`delete from attendance_events where project_id in (${jobs})`;
      await tx`update expense_lines set project_id = null where project_id in (${jobs})`;
      await tx`delete from project_assignments where project_id in (${jobs})`;
      await tx`delete from projects where project_no like 'F4/PRJ/2098-99/%'`;
      await tx`delete from sales_orders where so_no like 'F4/SO/2098-99/%'`;
    }),
  );
}

afterAll(async () => {
  await removeJobs();
  await closeDb();
});

describe('hr.attendance.site.set', () => {
  it('is HR’s: anyone else is refused at the guard', async () => {
    const input = {
      entityId: E,
      name: `f4 refused ${testTag(6)}`,
      kind: 'office',
      ...OFFICE,
    };
    expect(await failure(office, setAttendanceSite, input)).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
  });

  it('keeps a company’s office only in a request acting for it', async () => {
    const input = { entityId: OTHER, name: 'f4 other office', kind: 'office', ...OFFICE };
    expect(await failure(hr, setAttendanceSite, input)).toMatchObject({
      code: 'forbidden',
      reason: 'config_company_scope',
    });
  });

  it('adds an office with the named radius, and archives it', async () => {
    const site = await run<AttendanceSiteDto>(hr, setAttendanceSite, {
      entityId: E,
      name: `f4 scratch ${testTag(6)}`,
      kind: 'hub',
      lat: 27,
      lng: 76,
    });
    expect(site).toMatchObject({
      kind: 'hub',
      radiusM: WORKSHOP_DEFAULTS.attendance.geofenceMetres,
    });
    const { archivedAt, ...values } = asRead(site);
    expect(archivedAt).toBeNull();
    // Another moves it meanwhile: the older form is refused, and the move stays.
    const moved = await run<AttendanceSiteDto>(hr, setAttendanceSite, { ...values, lat: 27.5 });
    expect(await failure(hr, setAttendanceSite, { ...values, archived: true })).toMatchObject({
      code: 'conflict',
      reason: 'hr_setting_changed_meanwhile',
    });
    const archived = await run<AttendanceSiteDto>(hr, setAttendanceSite, {
      ...values,
      expectedUpdatedAt: moved.updatedAt,
      lat: moved.lat,
      archived: true,
    });
    expect(archived).toMatchObject({ lat: 27.5, lng: 76 });
    expect(archived.archivedAt).not.toBeNull();
  });
});

describe('hr.attendance.check_in', () => {
  it('is refused to an agent and to a principal without the grant', async () => {
    const selfie = await upload('attendance_selfie', engineer.id);
    const agent = principalFor('agent:orchestrator', [E]);
    expect(await failure(agent, checkIn, checkInput(selfie))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
    const bare = { ...engineer, permissions: [] };
    expect(await failure(bare, checkIn, checkInput(selfie))).toMatchObject({
      code: 'forbidden',
      stage: 'guard',
    });
  });

  it('is refused for a company outside the request', async () => {
    const selfie = await upload('attendance_selfie', engineer.id);
    expect(await failure(engineer, checkIn, checkInput(selfie, { entityId: OTHER }))).toMatchObject(
      { code: 'forbidden', reason: 'config_company_scope' },
    );
  });

  it('needs the person on the company’s staff list', async () => {
    const selfie = await upload('attendance_selfie', unlisted.id);
    expect(await failure(unlisted, checkIn, checkInput(selfie))).toMatchObject({
      code: 'forbidden',
      reason: 'own_employee_missing',
    });
  });

  it('works until the last day is over in India, and not after', async () => {
    const lastDay = (ahead: number | null) =>
      asMigrator(
        (m) => m`update employees
                    set active = ${ahead === null},
                        left_on = (now() at time zone 'Asia/Kolkata')::date + ${ahead}::int
                  where user_id = ${other.id} and entity_id = ${E}`,
      );
    const joined = await asMigrator(
      (m) => m`update employees set joined_on = '2020-01-01'
                where user_id = ${other.id} and entity_id = ${E} returning id`,
    );
    expect(joined).toHaveLength(1);
    try {
      for (const ahead of [30, 0]) {
        await lastDay(ahead);
        const selfie = await upload('attendance_selfie', other.id);
        await expect(run(other, checkIn, checkInput(selfie))).resolves.toBeDefined();
      }
      await lastDay(-1);
      const selfie = await upload('attendance_selfie', other.id);
      expect(await failure(other, checkIn, checkInput(selfie))).toMatchObject({
        code: 'forbidden',
        reason: 'own_employee_missing',
      });
      // Nor past the command: row security asks the same.
      const [own] = joined;
      await expect(
        asPrincipal(other, ({ tx }) =>
          tx.execute(sql`insert into expense_claims (id, entity_id, employee_id, month, created_by)
                         values (${newId()}, ${E}, ${String(own?.id)}, '2020-01-01', ${other.id})`),
        ),
      ).rejects.toBeDefined();
    } finally {
      await lastDay(null);
    }
  });

  it('needs the person’s own completed selfie', async () => {
    const theirs = await upload('attendance_selfie', other.id);
    const pending = await upload('attendance_selfie', engineer.id, 'pending');
    const receipt = await upload('expense_receipt', engineer.id);
    for (const selfie of [theirs, pending, receipt]) {
      expect(await failure(engineer, checkIn, checkInput(selfie))).toMatchObject({
        code: 'not_found',
        reason: 'attendance_selfie_missing',
      });
    }
  });

  it('records an office check-in with no office named yet, marked for review', async () => {
    // The offices earlier runs left are taken off the list; the next case adds this run's.
    await asMigrator(
      (m) => m`update attendance_sites set archived_at = now()
                where entity_id = ${E} and archived_at is null`,
    );
    const selfie = await upload('attendance_selfie', other.id);
    const event = await run<AttendanceEventDto>(other, checkIn, checkInput(selfie));
    expect(event).toMatchObject({
      attendanceSiteId: null,
      distanceM: null,
      withinGeofence: false,
      needsReview: true,
    });
  });

  it('measures against the nearest office: inside is clear, outside is recorded with its distance for review', async () => {
    await run(hr, setAttendanceSite, {
      entityId: E,
      name: `f4 office ${testTag(6)}`,
      kind: 'office',
      ...OFFICE,
      radiusM: 200,
    });
    const inside = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id)),
    );
    expect(inside).toMatchObject({ distanceM: 150, withinGeofence: true, needsReview: false });
    const outside = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), {
        type: 'office_out',
        geo: FAR,
      }),
    );
    expect(outside).toMatchObject({ distanceM: 1112, withinGeofence: false, needsReview: true });
    // A fix less precise than the geofence is marked for review even inside it.
    const blurred = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), {
        geo: { ...NEAR, accuracyM: 500 },
      }),
    );
    expect(blurred).toMatchObject({ withinGeofence: true, needsReview: true });
  });

  it('records a check-in once by its id, and once per selfie', async () => {
    const selfie = await upload('attendance_selfie', engineer.id);
    const input = checkInput(selfie);
    const first = await run<AttendanceEventDto>(engineer, checkIn, input);
    const again = await run<AttendanceEventDto>(engineer, checkIn, { ...input, geo: FAR });
    expect(again).toEqual(first);
    const [row] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from attendance_events
                                 where selfie_file_id = ${selfie}`,
    );
    expect(row?.n).toBe(1);
    expect(await failure(engineer, checkIn, { ...input, id: newId() })).toMatchObject({
      code: 'conflict',
      reason: 'attendance_selfie_used',
    });
    // The id with another time, kind or job is another check-in, never answered as if it were kept.
    const { project, site } = await projectAt(OFFICE, engineer.id);
    for (const other of [
      { at: hoursAgo(3) },
      { type: 'office_out' },
      { type: 'site_in', projectId: project, siteId: site },
    ]) {
      expect(await failure(engineer, checkIn, { ...input, ...other })).toMatchObject({
        code: 'conflict',
        reason: 'record_id_taken',
      });
    }
    // Its id, sent by someone who cannot read the check-in, is taken: the key names the reason.
    expect(
      await failure(stranger, checkIn, {
        ...input,
        selfieFileId: await upload('attendance_selfie', stranger.id),
      }),
    ).toMatchObject({ code: 'conflict', reason: 'record_id_taken' });
  });

  it('marks for review a check-in dated ahead of the office’s clock, and keeps it', async () => {
    await run(hr, setAttendanceSite, {
      entityId: E,
      name: `f4 office ${testTag(6)}`,
      kind: 'office',
      ...OFFICE,
      radiusM: 200,
    });
    const at = (aheadMs: number) => new Date(Date.now() + aheadMs).toISOString();
    const fast = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), { at: at(60 * 1000) }),
    );
    expect(fast).toMatchObject({ withinGeofence: true, needsReview: false });
    const ahead = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), {
        at: at(CHECK_IN_CLOCK_AHEAD_MS + 60 * 60 * 1000),
      }),
    );
    expect(ahead).toMatchObject({ withinGeofence: true, needsReview: true });
    // An earlier time is a check-in made offline, sent late: as it is.
    const late = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), {
        at: at(-6 * 60 * 60 * 1000),
      }),
    );
    expect(late).toMatchObject({ withinGeofence: true, needsReview: false });
  });

  it('checks an engineer in at the site of a visit they are on, and nobody else', async () => {
    const { project, site } = await projectAt(OFFICE, engineer.id);
    const atSite = (selfie: string) =>
      checkInput(selfie, { type: 'site_in', projectId: project, siteId: site });
    const event = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      atSite(await upload('attendance_selfie', engineer.id)),
    );
    expect(event).toMatchObject({
      projectId: project,
      attendanceSiteId: null,
      distanceM: 150,
      needsReview: false,
    });
    expect(
      await failure(stranger, checkIn, atSite(await upload('attendance_selfie', stranger.id))),
    ).toMatchObject({ code: 'not_found', reason: 'attendance_visit_missing' });
    // Another project's site is not this visit's.
    const elsewhere = await projectAt(OFFICE, engineer.id);
    expect(
      await failure(engineer, checkIn, {
        ...atSite(await upload('attendance_selfie', engineer.id)),
        siteId: elsewhere.site,
      }),
    ).toMatchObject({ code: 'not_found', reason: 'attendance_visit_missing' });
  });

  it('marks a check-in at a site with no position for review, never refusing it', async () => {
    const { project, site } = await projectAt(null, engineer.id);
    const event = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), {
        type: 'site_out',
        projectId: project,
        siteId: site,
      }),
    );
    expect(event).toMatchObject({ distanceM: null, withinGeofence: false, needsReview: true });
  });

  it('records a check-in sent with no place for review, at an office and on a visit, never refusing it', async () => {
    await run(hr, setAttendanceSite, {
      entityId: E,
      name: `f4 office ${testTag(6)}`,
      kind: 'office',
      ...OFFICE,
      radiusM: 200,
    });
    const stored = async (id: string) => {
      const [row] = await asMigrator(
        (m) =>
          m<
            { lat: string | null; lng: string | null; accuracy_m: number | null }[]
          >`select lat, lng, accuracy_m from attendance_events where id = ${id}`,
      );
      return row;
    };
    const none = { lat: null, lng: null, accuracy_m: null };
    const forReview = {
      attendanceSiteId: null,
      accuracyM: null,
      distanceM: null,
      withinGeofence: false,
      needsReview: true,
    };

    const office = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), { geo: undefined }),
    );
    expect(office).toMatchObject({ ...forReview, projectId: null });
    expect(await stored(office.id)).toEqual(none);

    const { project, site } = await projectAt(OFFICE, engineer.id);
    const onVisit = (selfie: string) =>
      checkInput(selfie, {
        type: 'site_in',
        projectId: project,
        siteId: site,
        geo: undefined,
      });
    const visit = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      onVisit(await upload('attendance_selfie', engineer.id)),
    );
    expect(visit).toMatchObject({ ...forReview, projectId: project });
    expect(await stored(visit.id)).toEqual(none);

    // No place is no way past the other checks: the visit is still the person's own, the company
    // still theirs.
    expect(
      await failure(stranger, checkIn, onVisit(await upload('attendance_selfie', stranger.id))),
    ).toMatchObject({ code: 'not_found', reason: 'attendance_visit_missing' });
    expect(
      await failure(
        engineer,
        checkIn,
        checkInput(await upload('attendance_selfie', engineer.id), {
          entityId: OTHER,
          geo: undefined,
        }),
      ),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });

    const rows = await auditOf(visit.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.after).toMatchObject({ needsReview: true, withinGeofence: false });
    expect(JSON.stringify(rows)).not.toMatch(/"(lat|lng|geo|accuracyM)"/);
  });

  it('goes back to the phone of the person who made it, never to HR’s, an Executive’s or an agent’s', async () => {
    const spec = SYNC_REGISTRY.find((c) => c.collection === 'attendance_events');
    if (spec === undefined) throw new Error('no check-ins in the pull');
    const pulled = (who: Principal) =>
      asPrincipal(who, async ({ tx }) => {
        const rows = await tx.execute<{ id: string }>(sql`select s.id from (${spec.source()}) s`);
        return rows.map((r) => r.id);
      });
    const { id } = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id)),
    );
    expect(await pulled(engineer)).toContain(id);
    for (const who of [hr, executive, stranger, principalFor('agent:triage', [E])]) {
      expect(await pulled(who)).not.toContain(id);
    }
    // HR and an Executive do read it at the office: it is the pull that keeps to their own.
    for (const who of [hr, executive]) {
      const seen = await asPrincipal(who, ({ tx }) =>
        tx.execute<{ id: string }>(sql`select id from attendance_events where id = ${id}`),
      );
      expect(seen).toHaveLength(1);
    }
  });

  it('audits the check-in with no position', async () => {
    const event = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), { geo: FAR }),
    );
    const rows = await auditOf(event.id);
    expect(rows).toHaveLength(1);
    const text = JSON.stringify(rows);
    // Nor the latitude; the seconds of a time (10:41:26.517) are not one.
    expect(text).not.toMatch(/(?<!\d:)26\.51/);
    expect(text).not.toContain('"lat"');
    expect(rows[0]?.after).toMatchObject({ needsReview: true, distanceMetres: 1112 });
  });

  it('keeps the phone’s own time beside the office’s, in the audit row alone', async () => {
    const at = new Date().toISOString();
    const deviceAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const event = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), { at, deviceAt }),
    );
    // Recorded at the office's time; the phone's changes neither that nor the mark for review.
    expect(event).toMatchObject({ occurredAt: at });
    expect(JSON.stringify(event)).not.toContain(deviceAt);
    const input = async (id: string) =>
      (
        await asMigrator(
          (m) => m<{ input: Record<string, unknown> }[]>`
            select input_json as input from audit_logs
             where aggregate_id = ${id} and command = 'hr.attendance.check_in'`,
        )
      )[0]?.input;
    expect(await input(event.id)).toMatchObject({ at, deviceAt });
    // An app that sends none is taken as before.
    const older = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      checkInput(await upload('attendance_selfie', engineer.id), { at }),
    );
    expect(older.needsReview).toBe(event.needsReview);
    expect(await input(older.id)).not.toHaveProperty('deviceAt');
  });
});

/** A site check-in or check-out of `project`, with a selfie of `who`'s own. */
async function siteInput(
  who: Principal,
  type: 'site_in' | 'site_out',
  project: string,
  extra: Record<string, unknown> = {},
) {
  const selfie = await upload('attendance_selfie', who.id);
  return checkInput(selfie, { type, projectId: project, ...extra });
}

/** What the office keeps of a check-in's place. */
async function storedPlace(id: string) {
  const [row] = await asMigrator(
    (m) => m<
      {
        lat: string | null;
        distance_m: number | null;
        customer_site_id: string | null;
        project_id: string | null;
        needs_review: boolean;
      }[]
    >`select lat, distance_m, customer_site_id, project_id, needs_review
        from attendance_events where id = ${id}`,
  );
  return row;
}

const eventsAt = async (projectId: string) =>
  asMigrator(
    (m) => m<{ type: string; occurred_at: Date }[]>`
      select type, occurred_at from attendance_events
       where project_id = ${projectId} order by occurred_at, id`,
  );

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

/** What became of a project at the office. */
const projectNow = (
  projectId: string,
  now: {
    ownerId?: string;
    siteId?: string;
    state?: 'active' | 'on_hold' | 'completed' | 'cancelled';
  },
) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      const state = now.state ?? 'active';
      await tx`update projects set state = ${state},
                 owner_id = coalesce(${now.ownerId ?? null}::uuid, owner_id),
                 site_id = coalesce(${now.siteId ?? null}::uuid, site_id),
                 hold_reason = ${state === 'on_hold' ? 'f4 on hold' : null},
                 cancel_reason = ${state === 'cancelled' ? 'f4 cancelled' : null}
               where id = ${projectId}`;
    }),
  );

const takenOff = (projectId: string, personId: string) =>
  asMigrator(
    (m) => m`delete from project_assignments
              where project_id = ${projectId} and person_id = ${personId}`,
  );

describe('a check-in at a job whose site is not entered', () => {
  const noSite = (assignee = engineer.id, options = {}) =>
    projectAt(OFFICE, assignee, { noSite: true, ...options });

  it('is taken with the job and where the phone was, measured from nothing, for review', async () => {
    // An office of the company stands where the phone is: the check-in is not measured from it.
    await run(hr, setAttendanceSite, {
      entityId: E,
      name: `f4 office ${testTag(6)}`,
      kind: 'office',
      ...OFFICE,
      radiusM: 200,
    });
    const { project } = await noSite();
    for (const type of ['site_in', 'site_out'] as const) {
      const event = await run<AttendanceEventDto>(
        engineer,
        checkIn,
        await siteInput(engineer, type, project),
      );
      expect(event).toMatchObject({
        type,
        projectId: project,
        attendanceSiteId: null,
        distanceM: null,
        accuracyM: 12,
        withinGeofence: false,
        needsReview: true,
      });
      expect(await storedPlace(event.id)).toEqual({
        lat: '26.501350',
        distance_m: null,
        customer_site_id: null,
        project_id: project,
        needs_review: true,
      });
      expect((await auditOf(event.id))[0]?.after).toMatchObject({ distanceMetres: null });
    }
  });

  it('is taken with the phone’s location off too, and once by its id', async () => {
    const { project } = await noSite();
    const input = await siteInput(engineer, 'site_in', project, { geo: undefined });
    const event = await run<AttendanceEventDto>(engineer, checkIn, input);
    expect(event).toMatchObject({ accuracyM: null, distanceM: null, needsReview: true });
    expect(await run<AttendanceEventDto>(engineer, checkIn, input)).toEqual(event);
    expect(await eventsAt(project)).toHaveLength(1);
  });

  it('is refused at a job of another person or company, and at one that does not exist', async () => {
    const { project } = await noSite();
    const elsewhere = await noSite(engineer.id, { entityId: OTHER });
    const refused = { code: 'not_found', reason: 'attendance_visit_missing' };
    expect(
      await failure(stranger, checkIn, await siteInput(stranger, 'site_in', project)),
    ).toMatchObject(refused);
    for (const id of [elsewhere.project, newId()]) {
      expect(
        await failure(engineer, checkIn, await siteInput(engineer, 'site_in', id)),
      ).toMatchObject(refused);
    }
    expect(await eventsAt(project)).toEqual([]);
    expect(await eventsAt(elsewhere.project)).toEqual([]);
  });

  it('is taken with the job’s own site, for review, where the office entered one meanwhile', async () => {
    // In and out with no signal while the job had no site; the office enters it; then both arrive.
    const { project, site } = await projectAt(OFFICE, engineer.id);
    for (const [type, hours] of [
      ['site_in', 8],
      ['site_out', 1],
    ] as const) {
      const event = await run<AttendanceEventDto>(
        engineer,
        checkIn,
        await siteInput(engineer, type, project, { at: hoursAgo(hours) }),
      );
      expect(event).toMatchObject({ distanceM: 150, withinGeofence: true, needsReview: true });
      expect(await storedPlace(event.id)).toMatchObject({ customer_site_id: site });
    }
    // One not on the job is told nothing of its site.
    expect(
      await failure(stranger, checkIn, await siteInput(stranger, 'site_in', project)),
    ).toMatchObject({ code: 'not_found', reason: 'attendance_visit_missing' });
    expect(await eventsAt(project)).toHaveLength(2);
  });

  it('is left by a phone that still knows of no site, by the site it was recorded with', async () => {
    const { project, site } = await projectAt(OFFICE, engineer.id);
    await run(
      engineer,
      checkIn,
      await siteInput(engineer, 'site_in', project, { at: hoursAgo(5) }),
    );
    await takenOff(project, engineer.id);
    const out = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      await siteInput(engineer, 'site_out', project),
    );
    expect(out).toMatchObject({ distanceM: 150, needsReview: true });
    expect(await storedPlace(out.id)).toMatchObject({ customer_site_id: site });
  });

  it('tells its decider so, and of a time that does not fit, never that the phone was unsure', async () => {
    const { project, site } = await projectAt(OFFICE, engineer.id);
    const visit = { siteId: site };
    const sent: string[] = [];
    // The site the phone did not know; out dated before the check-in; out more than a day after it.
    for (const [type, hours, extra] of [
      ['site_in', 60, {}],
      ['site_out', 61, visit],
      ['site_in', 50, visit],
      ['site_out', 20, visit],
    ] as const) {
      const { id, needsReview } = await run<AttendanceEventDto>(
        engineer,
        checkIn,
        await siteInput(engineer, type, project, { ...extra, at: hoursAgo(hours) }),
      );
      if (needsReview) sent.push(id);
    }
    expect(await Promise.all(sent.map(causeOf))).toEqual([
      'time_or_site',
      'time_or_site',
      'time_or_site',
    ]);
  });

  it('is refused when it names a site the job does not have', async () => {
    const { project, site } = await noSite();
    for (const siteId of [site, newId()]) {
      expect(
        await failure(engineer, checkIn, await siteInput(engineer, 'site_in', project, { siteId })),
      ).toMatchObject({ code: 'not_found', reason: 'attendance_visit_missing' });
    }
    expect(await eventsAt(project)).toEqual([]);
  });

  it('says so to the office at each check-in there, and not at a check-out or a job with a site', async () => {
    const said = (projectId: string) =>
      asMigrator(
        (m) => m<{ type: string; payload: unknown }[]>`
          select type, payload_json as payload from outbox_events
           where aggregate_id = ${projectId} order by created_at, id`,
      );
    const { project } = await noSite();
    const { id } = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      await siteInput(engineer, 'site_in', project),
    );
    await run(engineer, checkIn, await siteInput(engineer, 'site_out', project));
    expect(await said(project)).toEqual([
      { type: 'projects.project.site_missing', payload: { v: 1, checkInId: id } },
    ]);
    const known = await projectAt(OFFICE, engineer.id);
    await run(
      engineer,
      checkIn,
      await siteInput(engineer, 'site_in', known.project, { siteId: known.site }),
    );
    expect(await said(known.project)).toEqual([]);
  });

  it('says how far to nobody: not on the days, in the review or in the copy of their records', async () => {
    const walker = await person('field_engineer', 'f4 walker');
    const { project, site } = await projectAt(OFFICE, walker.id);
    const none = await noSite(walker.id);
    const ids: string[] = [];
    for (const visit of [
      { siteId: undefined, of: none.project },
      { siteId: site, of: project },
    ]) {
      const { id } = await run<AttendanceEventDto>(
        walker,
        checkIn,
        await siteInput(walker, 'site_in', visit.of, { siteId: visit.siteId, geo: FAR }),
      );
      ids.push(id);
    }
    const [siteless = '', far = ''] = ids;
    const [record] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from employees where user_id = ${walker.id}`,
    );
    const employeeId = record?.id ?? '';

    const rows: CheckInToReviewDto[] = [];
    let cursor: string | null = null;
    do {
      const at: string | null = cursor;
      const page: CheckInsToReviewDto = await asPrincipal(hr, (ctx) =>
        listCheckInsToReview(ctx, { entityId: E, cursor: at }),
      );
      rows.push(...page.rows.filter((r) => ids.includes(r.id)));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(rows.find((r) => r.id === siteless)).toMatchObject({
      atSite: true,
      noJobSite: true,
      distanceM: null,
      accuracyM: 12,
    });
    expect(rows.find((r) => r.id === far)).toMatchObject({ noJobSite: false, distanceM: 1112 });
    expect(await causeOf(siteless)).toBe('no_job_site');
    expect(await causeOf(far)).toBe('outside');

    const today = istCalendarDate(new Date());
    const mine = await asPrincipal(walker, (ctx) =>
      readMyAttendanceMonth(ctx, { month: today.slice(0, 7) }),
    );
    // The one that was away says so, and the one at the job with no site says that instead.
    const day = mine.days.find((d) => d.checkIns.length > 0);
    expect(day?.marks).toEqual(['outside_geofence', 'no_job_site']);

    const [request, file] = [newId(), newId()];
    await asMigrator(
      (
        m,
      ) => m`insert into privacy_requests (id, entity_id, kind, subject_kind, employee_id, details,
                 received_on, due_on, state, handled_by, export_requested_at,
                 export_requested_file_id, created_by)
        values (${request}, ${E}, 'access', 'employee', ${employeeId}, 'f4 asked for a copy',
                '2026-11-20', '2026-12-20', 'in_progress', ${hr.id}, now(), ${file}, ${hr.id})`,
    );
    const workers = principalFor('system:workers', [E], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    const [copy] = await asPrincipal(workers, ({ tx }) =>
      tx.execute<{ within: (boolean | null)[] }>(sql`
        select array(select (a ->> 'withinSite')::boolean
                       from jsonb_array_elements(app.privacy_export_records(
                              ${E}::smallint, ${request}::uuid, ${file}::uuid) -> 'attendance') a
                      order by a ->> 'at', a ->> 'type') as within`),
    );
    expect(copy?.within).toEqual([null, false]);
  });

  it('is told once a project to whoever runs it, also when two arrive at once', async () => {
    const manager = await person('project_manager', 'f4 manager');
    const { project } = await noSite();
    await projectNow(project, { ownerId: manager.id });
    const workers = principalFor('system:workers', [E], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    const tell = () =>
      run(workers, notifyEvent, {
        event: 'projects.project.site_missing',
        entityId: E,
        eventId: newId(),
        projectId: project,
      });
    const told = async () =>
      (
        await asMigrator(
          (m) => m<{ user_id: string }[]>`
            select user_id from notifications
             where subject_id = ${project} and type = 'project_site_missing'`,
        )
      ).map((r) => r.user_id);
    await Promise.all([tell(), tell()]);
    await tell();
    expect(await told()).toEqual([manager.id]);

    // Nobody runs it: the company's writers of projects, each once, and nobody else.
    const unowned = await noSite();
    const people = () =>
      asPrincipal(workers, async ({ tx }) => {
        const rows = await tx.execute<{ user_id: string }>(
          sql`select user_id from app.notice_site_missing_people(${E}::smallint, ${unowned.project}::uuid)`,
        );
        return rows.map((r) => r.user_id);
      });
    expect(await people()).toContain(manager.id);
    expect(await people()).not.toContain(engineer.id);
    // Its site entered since, or the project over: there is nothing left to correct.
    await projectNow(unowned.project, { state: 'completed' });
    expect(await people()).toEqual([]);
    await projectNow(unowned.project, { siteId: unowned.site });
    expect(await people()).toEqual([]);
  });
});

describe('a check-out of somebody taken off the job', () => {
  const NOT_IN = { code: 'not_found', reason: 'attendance_not_checked_in' };
  type Input = Record<string, unknown>;

  /** `who` checked in at a job of theirs `hours` ago, and was taken off it since. */
  async function inAndTakenOff(
    who: Principal,
    { hours = 4, noSite = false }: { hours?: number; noSite?: boolean } = {},
  ) {
    const { project, site } = await projectAt(OFFICE, who.id, { noSite });
    const visit = { projectId: project, ...(noSite ? {} : { siteId: site }) };
    await run(
      who,
      checkIn,
      await siteInput(who, 'site_in', project, { ...visit, at: hoursAgo(hours) }),
    );
    await takenOff(project, who.id);
    return { project, visit };
  }
  const outAt = (who: Principal, visit: { projectId: string }, extra: Input = {}) =>
    siteInput(who, 'site_out', visit.projectId, { ...visit, ...extra });

  it('is taken as it was sent, once, and a new check-in there is refused', async () => {
    const { project, visit } = await inAndTakenOff(engineer);
    const at = hoursAgo(1);
    const out = await outAt(engineer, visit, { at, geo: FAR });
    const event = await run<AttendanceEventDto>(engineer, checkIn, out);
    expect(event).toMatchObject({
      type: 'site_out',
      occurredAt: at,
      projectId: project,
      distanceM: 1112,
      withinGeofence: false,
      needsReview: true,
    });
    expect(await storedPlace(event.id)).toMatchObject({
      lat: '26.510000',
      customer_site_id: visit.siteId,
    });
    // Sent again after a lost answer it is the same one; another is a second check-out.
    expect(await run<AttendanceEventDto>(engineer, checkIn, out)).toEqual(event);
    expect(await failure(engineer, checkIn, await outAt(engineer, visit))).toMatchObject(NOT_IN);
    expect(
      await failure(engineer, checkIn, await outAt(engineer, visit, { at: hoursAgo(2) })),
    ).toMatchObject(NOT_IN);
    expect(
      await failure(engineer, checkIn, await siteInput(engineer, 'site_in', project, visit)),
    ).toMatchObject({ code: 'not_found', reason: 'attendance_visit_missing' });
    expect((await eventsAt(project)).map((e) => e.type)).toEqual(['site_in', 'site_out']);
  });

  it('is near enough when it was, without a review', async () => {
    const { visit } = await inAndTakenOff(engineer);
    expect(
      await run<AttendanceEventDto>(engineer, checkIn, await outAt(engineer, visit)),
    ).toMatchObject({ distanceM: 150, withinGeofence: true, needsReview: false });
  });

  it('is taken whatever became of the project and of its site', async () => {
    for (const state of ['on_hold', 'completed', 'cancelled'] as const) {
      const { project, visit } = await inAndTakenOff(engineer);
      await projectNow(project, { state });
      const out = await run<AttendanceEventDto>(engineer, checkIn, await outAt(engineer, visit));
      expect(out).toMatchObject({ type: 'site_out', projectId: project });
    }
    // In at a job with no site, whose site the office entered since: out of where they were in.
    for (const off of [true, false]) {
      const { project, visit } = await inAndTakenOff(engineer, { noSite: true });
      const later = await projectAt(OFFICE, other.id);
      await projectNow(project, { siteId: later.site });
      if (!off) {
        await asMigrator(
          (
            m,
          ) => m`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
            values (${newId()}, ${E}, ${project}, ${engineer.id}, ${hr.id})`,
        );
      }
      const out = await run<AttendanceEventDto>(engineer, checkIn, await outAt(engineer, visit));
      expect(out).toMatchObject({ projectId: project, distanceM: null, needsReview: true });
    }
  });

  it('is never another person’s, nor one with no check-in, nor of another site or company', async () => {
    const { project, visit } = await inAndTakenOff(engineer);
    // A colleague on the job checks out as anyone on it does; one who is not on it does not.
    expect(await failure(stranger, checkIn, await outAt(stranger, visit))).toMatchObject(NOT_IN);
    const elsewhere = await projectAt(OFFICE, stranger.id);
    for (const wrong of [
      { projectId: project, siteId: elsewhere.site },
      { projectId: elsewhere.project, siteId: elsewhere.site },
      { projectId: newId(), siteId: elsewhere.site },
    ]) {
      expect(
        await failure(
          engineer,
          checkIn,
          await siteInput(engineer, 'site_out', wrong.projectId, wrong),
        ),
      ).toMatchObject(NOT_IN);
    }
    expect(
      await failure(engineer, checkIn, await outAt(engineer, visit, { entityId: OTHER })),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });
    expect(await eventsAt(project)).toHaveLength(1);
    // No longer on the staff list, they record nothing.
    const left = await person('field_engineer', 'f4 left');
    const theirs = await inAndTakenOff(left);
    await asMigrator(
      (m) =>
        m`update employees set active = false, joined_on = '2020-01-01', left_on = '2025-01-01'
           where user_id = ${left.id}`,
    );
    expect(await failure(left, checkIn, await outAt(left, theirs.visit))).toMatchObject({
      reason: 'own_employee_missing',
    });
  });

  it('is of the check-in before it, however late it comes and from whichever phone', async () => {
    const { project, site } = await projectAt(OFFICE, engineer.id);
    const visit = { projectId: project, siteId: site };
    const came = (hours: number) =>
      siteInput(engineer, 'site_in', project, { ...visit, at: hoursAgo(hours) });
    // One phone was in from 9 to 7 hours ago and has no signal; the other is in from 5 hours ago.
    await run(engineer, checkIn, await came(9));
    await run(engineer, checkIn, await came(5));
    await takenOff(project, engineer.id);
    const out = async (hours: number) => outAt(engineer, visit, { at: hoursAgo(hours) });
    await run(engineer, checkIn, await out(1));
    // The first phone's comes last, and is still the end of its own check-in; no other is.
    await run(engineer, checkIn, await out(7));
    for (const hours of [8, 6, 4, 0.5]) {
      expect(await failure(engineer, checkIn, await out(hours))).toMatchObject(NOT_IN);
    }
    expect((await eventsAt(project)).map((e) => e.type)).toEqual([
      'site_in',
      'site_out',
      'site_in',
      'site_out',
    ]);
  });

  it('is of the check-in after it by a clock put back, also with a closed visit before it', async () => {
    const { project, site } = await projectAt(OFFICE, engineer.id);
    const visit = { projectId: project, siteId: site };
    const came = async (hours: number) =>
      run(
        engineer,
        checkIn,
        await siteInput(engineer, 'site_in', project, { ...visit, at: hoursAgo(hours) }),
      );
    const leaves = async (hours: number) => outAt(engineer, visit, { at: hoursAgo(hours) });
    await came(26);
    await run(engineer, checkIn, await leaves(20));
    await came(1);
    await takenOff(project, engineer.id);
    // Ten minutes before the check-in it ends.
    const out = await run<AttendanceEventDto>(engineer, checkIn, await leaves(1 + 1 / 6));
    expect(out).toMatchObject({ withinGeofence: true, needsReview: true });
    // Neither that one again nor one with a right clock: the visit has its end.
    for (const hours of [1 + 1 / 6, 1.5, 0.5, 21, 30]) {
      expect(await failure(engineer, checkIn, await leaves(hours))).toMatchObject(NOT_IN);
    }
    expect(await eventsAt(project)).toHaveLength(4);
  });

  it('is not ended beforehand by a check-out recorded before the person came', async () => {
    const { project, site } = await projectAt(OFFICE, engineer.id);
    const visit = { projectId: project, siteId: site };
    await run(engineer, checkIn, await outAt(engineer, visit, { at: hoursAgo(9) }));
    await run(
      engineer,
      checkIn,
      await siteInput(engineer, 'site_in', project, { ...visit, at: hoursAgo(4) }),
    );
    await takenOff(project, engineer.id);
    expect(
      await run<AttendanceEventDto>(engineer, checkIn, await outAt(engineer, visit)),
    ).toMatchObject({ type: 'site_out', needsReview: false });
  });

  it('is for review more than a day after its check-in, on the job or off it', async () => {
    for (const [hours, needsReview] of [
      [23, false],
      [25, true],
    ] as const) {
      const off = await inAndTakenOff(engineer, { hours });
      expect(
        await run<AttendanceEventDto>(engineer, checkIn, await outAt(engineer, off.visit)),
      ).toMatchObject({ withinGeofence: true, needsReview });
      const { project, site } = await projectAt(OFFICE, engineer.id);
      const visit = { projectId: project, siteId: site };
      await run(
        engineer,
        checkIn,
        await siteInput(engineer, 'site_in', project, { ...visit, at: hoursAgo(hours) }),
      );
      expect(
        await run<AttendanceEventDto>(engineer, checkIn, await outAt(engineer, visit)),
      ).toMatchObject({ withinGeofence: true, needsReview });
    }
  });

  it('is one answer for one check-out sent twice at the same instant', async () => {
    const { project, visit } = await inAndTakenOff(engineer);
    const out = await outAt(engineer, visit);
    const [one, two] = await Promise.all([
      run<AttendanceEventDto>(engineer, checkIn, out),
      run<AttendanceEventDto>(engineer, checkIn, out),
    ]);
    expect(two).toEqual(one);
    expect(await eventsAt(project)).toHaveLength(2);
  });

  it('is taken once when two phones send one at the same instant', async () => {
    const { project, visit } = await inAndTakenOff(engineer);
    const both = await Promise.all([outAt(engineer, visit), outAt(engineer, visit)]);
    const answers = await Promise.all(
      both.map((input) =>
        run(engineer, checkIn, input).then(
          () => 'taken',
          (e: unknown) => (e as { details?: { reason?: string } }).details?.reason,
        ),
      ),
    );
    expect(answers.sort()).toEqual(['attendance_not_checked_in', 'taken']);
    expect(await eventsAt(project)).toHaveLength(2);
  });

  it('is taken with its own time by a clock put back, for review, and is still the only one', async () => {
    const { project, visit } = await inAndTakenOff(engineer);
    const at = hoursAgo(30);
    const out = await run<AttendanceEventDto>(
      engineer,
      checkIn,
      await outAt(engineer, visit, { at }),
    );
    expect(out).toMatchObject({ occurredAt: at, withinGeofence: true, needsReview: true });
    for (const again of [hoursAgo(31), hoursAgo(0)]) {
      expect(
        await failure(engineer, checkIn, await outAt(engineer, visit, { at: again })),
      ).toMatchObject(NOT_IN);
    }
    expect(await eventsAt(project)).toHaveLength(2);
  });

  it('stays as it was for a person still on the job', async () => {
    const { project, site } = await projectAt(OFFICE, engineer.id);
    const visit = { projectId: project, siteId: site };
    for (let i = 0; i < 2; i += 1) await run(engineer, checkIn, await outAt(engineer, visit));
    expect(await eventsAt(project)).toHaveLength(2);
  });
});

describe('finance.expense.claim', () => {
  const line = (receiptFileId: string | null, extra: Record<string, unknown> = {}) => ({
    id: newId(),
    category: 'fuel',
    spentOn: '2026-03-02',
    amount: '640.50',
    description: 'Diesel for the site visit',
    receiptFileId,
    projectId: null,
    ...extra,
  });

  it('is refused to an agent and to a principal without the grant', async () => {
    const agent = principalFor('agent:orchestrator', [E]);
    const input = { id: newId(), entityId: E, lines: [] };
    for (const command of [createExpenseClaim, updateExpenseClaim, submitExpenseClaim]) {
      const given = command === submitExpenseClaim ? { id: input.id, entityId: E } : input;
      expect(await failure(agent, command, given)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
      expect(await failure({ ...office, permissions: [] }, command, given)).toMatchObject({
        code: 'forbidden',
        stage: 'guard',
      });
    }
  });

  it('is refused for a company outside the request', async () => {
    const draft = await run<ExpenseClaimDto>(office, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [],
    });
    for (const command of [createExpenseClaim, updateExpenseClaim, submitExpenseClaim]) {
      const given =
        command === submitExpenseClaim
          ? { id: draft.id, entityId: OTHER }
          : { id: draft.id, entityId: OTHER, lines: [] };
      expect(await failure(office, command, given)).toMatchObject({
        code: 'forbidden',
        reason: 'config_company_scope',
      });
    }
  });

  it('makes a draft, takes its receipt, and submits it with its total', async () => {
    const first = line(null);
    const draft = await run<ExpenseClaimDto>(office, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [first, line(await upload('expense_receipt', office.id), { amount: '99.50' })],
    });
    expect(draft).toMatchObject({ state: 'draft', total: '740.00', submittedAt: null });
    expect(await failure(office, submitExpenseClaim, { id: draft.id, entityId: E })).toMatchObject({
      code: 'validation_failed',
      reason: 'expense_receipts_missing',
    });
    const withReceipt = { ...first, receiptFileId: await upload('expense_receipt', office.id) };
    const updated = await run<ExpenseClaimDto>(office, updateExpenseClaim, {
      id: draft.id,
      entityId: E,
      lines: [withReceipt],
    });
    expect(updated.lines.map((l) => l.id)).toEqual([first.id]);
    expect(updated.total).toBe('640.50');
    expect(updated.lines[0]?.overLimit).toBe(false);
    const submitted = await run<ExpenseClaimDto>(office, submitExpenseClaim, {
      id: draft.id,
      entityId: E,
    });
    expect(submitted).toMatchObject({ state: 'submitted', total: '640.50' });
    expect(submitted.submittedAt).not.toBeNull();
    // Submitted, it is the office's: no more changes, and no second submit.
    expect(
      await failure(office, updateExpenseClaim, { id: draft.id, entityId: E, lines: [] }),
    ).toMatchObject({ code: 'conflict', reason: 'expense_claim_not_draft' });
    expect(await failure(office, submitExpenseClaim, { id: draft.id, entityId: E })).toMatchObject({
      code: 'conflict',
      reason: 'expense_claim_transition_not_allowed',
    });
  });

  it('refuses to submit a claim with no line', async () => {
    const draft = await run<ExpenseClaimDto>(office, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [],
    });
    expect(await failure(office, submitExpenseClaim, { id: draft.id, entityId: E })).toMatchObject({
      code: 'validation_failed',
      reason: 'expense_receipts_missing',
    });
  });

  it('makes a claim once by its id', async () => {
    const input = {
      id: newId(),
      entityId: E,
      lines: [line(await upload('expense_receipt', office.id))],
    };
    const first = await run<ExpenseClaimDto>(office, createExpenseClaim, input);
    const again = await run<ExpenseClaimDto>(office, createExpenseClaim, input);
    expect(again).toEqual(first);
    const [row] = await asMigrator(
      (m) =>
        m<
          { n: number }[]
        >`select count(*)::int as n from expense_lines where claim_id = ${first.id}`,
    );
    expect(row?.n).toBe(1);
    // Someone else's claim id is not theirs to send again.
    expect(await failure(other, createExpenseClaim, { ...input, lines: [] })).toMatchObject({
      code: 'conflict',
      reason: 'record_id_taken',
    });
  });

  it('lets nobody else change or submit a person’s claim, the Executive included', async () => {
    const draft = await run<ExpenseClaimDto>(office, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [line(await upload('expense_receipt', office.id))],
    });
    // Someone who cannot read it finds no claim; the Executive, who reads every claim, finds
    // someone else's.
    for (const [who, refused] of [
      [other, { code: 'not_found', reason: 'expense_claim_missing' }],
      [executive, { code: 'conflict', reason: 'record_id_taken' }],
    ] as const) {
      expect(
        await failure(who, updateExpenseClaim, { id: draft.id, entityId: E, lines: [] }),
      ).toMatchObject(refused);
      expect(await failure(who, submitExpenseClaim, { id: draft.id, entityId: E })).toMatchObject(
        refused,
      );
    }
    const [row] = await asMigrator(
      (m) => m<{ state: string; n: number }[]>`
        select c.state, (select count(*)::int from expense_lines l where l.claim_id = c.id) as n
          from expense_claims c where c.id = ${draft.id}`,
    );
    expect(row).toEqual({ state: 'draft', n: 1 });
  });

  it('takes only the person’s own receipts and projects they read', async () => {
    const theirs = await upload('expense_receipt', other.id);
    expect(
      await failure(office, createExpenseClaim, {
        id: newId(),
        entityId: E,
        lines: [line(theirs)],
      }),
    ).toMatchObject({ code: 'not_found', reason: 'expense_receipt_missing' });
    const { project } = await projectAt(OFFICE, engineer.id);
    expect(
      await failure(other, createExpenseClaim, {
        id: newId(),
        entityId: E,
        lines: [line(null, { projectId: project })],
      }),
    ).toMatchObject({ code: 'not_found', reason: 'expense_project_missing' });
    const onProject = await run<ExpenseClaimDto>(engineer, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [line(await upload('expense_receipt', engineer.id), { projectId: project })],
    });
    expect(onProject.lines[0]?.projectId).toBe(project);
    // A receipt is one line's.
    const used = onProject.lines[0]?.receiptFileId ?? '';
    expect(
      await failure(engineer, createExpenseClaim, {
        id: newId(),
        entityId: E,
        lines: [line(used)],
      }),
    ).toMatchObject({ code: 'conflict', reason: 'expense_receipt_used' });
  });

  it('takes no spend of a day still to come, today in India being the last', async () => {
    await clearOf(INDIA_MIDNIGHT);
    const day = (from: number) =>
      new Date(Date.now() + (5.5 + from * 24) * 60 * 60 * 1000).toISOString().slice(0, 10);
    const claim = (spentOn: string) => ({
      id: newId(),
      entityId: E,
      lines: [line(null, { spentOn })],
    });
    for (const spentOn of [day(1), '2099-12-01']) {
      expect(await failure(engineer, createExpenseClaim, claim(spentOn))).toMatchObject({
        code: 'validation_failed',
        reason: 'expense_day_to_come',
      });
    }
    const today = claim(day(0));
    await run(engineer, createExpenseClaim, today);
    expect(
      await failure(engineer, updateExpenseClaim, {
        ...today,
        lines: [{ ...today.lines[0], spentOn: day(1) }],
      }),
    ).toMatchObject({ reason: 'expense_day_to_come' });
  });

  /** The whole detail of the refusal of `lines`, sent as a new claim and as the change of a draft. */
  async function refusedDetails(who: Principal, lines: readonly unknown[]) {
    const draft = await run<ExpenseClaimDto>(who, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [],
    });
    const refusals: unknown[] = [];
    for (const [command, id] of [
      [createExpenseClaim, newId()],
      [updateExpenseClaim, draft.id],
    ] as const) {
      const error: unknown = await run(who, command, { id, entityId: E, lines }).then(
        () => undefined,
        (e: unknown) => e,
      );
      const e = error as { code?: string; details?: unknown } | undefined;
      refusals.push({ code: e?.code, details: e?.details });
    }
    return refusals;
  }

  it('names the line whose receipt cannot be used, by its position and nothing else', async () => {
    const ready = async () => line(await upload('expense_receipt', office.id));
    const deleted = await upload('expense_receipt', office.id);
    await asMigrator((m) => m`update files set deleted_at = now() where id = ${deleted}`);
    const refused = await upload('expense_receipt', office.id, 'rejected');
    const theirs = await upload('expense_receipt', other.id);
    for (const [bad, position] of [
      [theirs, 0],
      [refused, 1],
      [deleted, 2],
      [newId(), 2],
    ] as const) {
      const lines = [await ready(), await ready(), await ready()];
      lines[position] = line(bad);
      const refusal = {
        code: 'not_found',
        details: {
          reason: 'expense_receipt_missing',
          field: `lines.${String(position)}.receiptFileId`,
        },
      };
      expect(await refusedDetails(office, lines)).toEqual([refusal, refusal]);
    }
    // Of two, the first; a spend with no receipt yet is counted, not refused.
    const first = { reason: 'expense_receipt_missing', field: 'lines.1.receiptFileId' };
    expect(await refusedDetails(office, [line(null), line(refused), line(deleted)])).toEqual([
      { code: 'not_found', details: first },
      { code: 'not_found', details: first },
    ]);
  });

  /** Another claim of the person's, holding a receipt from its first save. */
  async function heldReceipt(who: Principal) {
    const receipt = await upload('expense_receipt', who.id);
    const claim = await run<ExpenseClaimDto>(who, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [line(receipt)],
    });
    return { receipt, claim };
  }

  const usedAt = (position: number) => ({
    code: 'conflict',
    details: {
      reason: 'expense_receipt_used',
      field: `lines.${String(position)}.receiptFileId`,
    },
  });

  it('names the line whose receipt is on another claim, and nothing of that claim', async () => {
    const { receipt, claim } = await heldReceipt(office);
    const fresh = async () => line(await upload('expense_receipt', office.id));
    const send = async () => [await fresh(), line(receipt), await fresh()];
    expect(await refusedDetails(office, await send())).toEqual([usedAt(1), usedAt(1)]);
    await run(office, submitExpenseClaim, { id: claim.id, entityId: E });
    expect(await refusedDetails(office, await send())).toEqual([usedAt(1), usedAt(1)]);
    // The first line in trouble is the one named, whatever its trouble is.
    expect(await refusedDetails(office, [line(receipt), line(newId())])).toEqual([
      usedAt(0),
      usedAt(0),
    ]);
    const unknown = {
      code: 'not_found',
      details: { reason: 'expense_receipt_missing', field: 'lines.0.receiptFileId' },
    };
    expect(await refusedDetails(office, [line(newId()), line(receipt)])).toEqual([
      unknown,
      unknown,
    ]);
  });

  it('names the second of two lines of one claim with the same receipt', async () => {
    const receipt = await upload('expense_receipt', office.id);
    const both = [line(null), line(receipt), line(receipt)];
    expect(await refusedDetails(office, both)).toEqual([usedAt(2), usedAt(2)]);
  });

  it('keeps a claim’s own receipt, saved again and moved to another of its lines', async () => {
    const { receipt, claim } = await heldReceipt(office);
    const own = claim.lines[0];
    const saved = { ...line(receipt), id: own?.id };
    const change = (lines: unknown[]) =>
      run<ExpenseClaimDto>(office, updateExpenseClaim, { id: claim.id, entityId: E, lines });
    expect((await change([saved])).lines[0]?.receiptFileId).toBe(receipt);
    expect((await change([line(receipt)])).lines[0]?.receiptFileId).toBe(receipt);
  });

  it('answers a receipt of a stranger’s claim as any file that is not the person’s', async () => {
    const { receipt } = await heldReceipt(other);
    const [onClaim, onNone] = [
      await refusedDetails(office, [line(receipt)]),
      await refusedDetails(office, [line(await upload('expense_receipt', other.id))]),
    ];
    expect(onClaim).toEqual(onNone);
    expect(onClaim[0]).toEqual({
      code: 'not_found',
      details: { reason: 'expense_receipt_missing', field: 'lines.0.receiptFileId' },
    });
  });

  it('leaves two claims made at once to the constraint, which one of them passes', async () => {
    const receipt = await upload('expense_receipt', office.id);
    const claimWith = () => ({ id: newId(), entityId: E, lines: [line(receipt)] });
    const first = claimWith();
    let made!: (pid: number) => void;
    let goOn!: () => void;
    const holding = new Promise<number>((resolve) => (made = resolve));
    const released = new Promise<void>((resolve) => (goOn = resolve));
    // The first claim is made and not yet committed, so the second cannot read it.
    const one = asPrincipal(office, async (context) => {
      await runCommand(createExpenseClaim, { context, audit, outbox }, first);
      const [row] = (await context.tx.execute(sql`select pg_backend_pid() as pid`)) as unknown as {
        pid: number;
      }[];
      made(row?.pid ?? 0);
      await released;
    });
    const pid = await holding;
    const two = failure(office, createExpenseClaim, claimWith());
    try {
      // A stranger learns nothing meanwhile: the file is not theirs.
      expect(await failure(other, createExpenseClaim, claimWith())).toMatchObject({
        code: 'not_found',
        reason: 'expense_receipt_missing',
      });
      await waitUntilOneWaitsOn(pid);
    } finally {
      goOn();
      await one;
    }
    expect(await two).toMatchObject({ code: 'conflict', reason: 'expense_receipt_used' });
    const rows = await asMigrator(
      (m) =>
        m<
          { claim: string }[]
        >`select claim_id as claim from expense_lines where receipt_file_id = ${receipt}`,
    );
    expect(rows).toEqual([{ claim: first.id }]);
  });

  it('names the first line whose job the person no longer reads, the receipts first', async () => {
    const { project } = await projectAt(OFFICE, engineer.id);
    const { project: closed } = await projectAt(OFFICE, stranger.id);
    const onJob = (projectId: string | null) => line(null, { projectId });
    const refusal = (field: string, reason = 'expense_project_missing') => ({
      code: 'not_found',
      details: { reason, field },
    });
    for (const [lines, expected] of [
      [[onJob(closed), onJob(project), onJob(null)], refusal('lines.0.projectId')],
      [[onJob(project), onJob(closed), onJob(closed)], refusal('lines.1.projectId')],
      [[onJob(null), onJob(project), onJob(closed)], refusal('lines.2.projectId')],
      [
        [onJob(closed), line(newId(), { projectId: project })],
        refusal('lines.1.receiptFileId', 'expense_receipt_missing'),
      ],
    ] as const) {
      expect(await refusedDetails(engineer, lines)).toEqual([expected, expected]);
    }
  });

  it('audits the claim’s state, total and lines, never a line’s amount', async () => {
    const claim = await run<ExpenseClaimDto>(office, createExpenseClaim, {
      id: newId(),
      entityId: E,
      lines: [line(await upload('expense_receipt', office.id), { amount: '313.37' })],
    });
    await run(office, submitExpenseClaim, { id: claim.id, entityId: E });
    const rows = await auditOf(claim.id);
    expect(rows.map((r) => r.command)).toEqual([
      'finance.expense.claim.create',
      'finance.expense.claim.submit',
    ]);
    expect(rows[1]?.after).toEqual({ state: 'submitted', claimTotal: '313.37', lineCount: 1 });
    expect(JSON.stringify(rows.map((r) => r.input))).not.toContain('313.37');
  });
});

describe('files.selfie.expire', () => {
  const workers = (entityIds: number[]) =>
    principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const later = () => new Date(Date.now() + 60_000).toISOString();

  it('is the worker’s: a person, HR included, is refused at the guard', async () => {
    const selfie = await upload('attendance_selfie', engineer.id);
    for (const p of [hr, engineer]) {
      expect(
        await failure(p, expireAttendanceSelfie, { entityId: E, fileId: selfie, before: later() }),
      ).toMatchObject({ code: 'forbidden', stage: 'guard' });
    }
  });

  it('is refused for a company outside the request', async () => {
    const selfie = await upload('attendance_selfie', engineer.id);
    expect(
      await failure(workers([E]), expireAttendanceSelfie, {
        entityId: OTHER,
        fileId: selfie,
        before: later(),
      }),
    ).toMatchObject({ code: 'forbidden', reason: 'config_company_scope' });
  });

  it('records a selfie deleted only once it is older than the cut-off, and only a selfie', async () => {
    const selfie = await upload('attendance_selfie', engineer.id);
    const receipt = await upload('expense_receipt', engineer.id);
    const early = new Date(Date.now() - 60_000).toISOString();
    expect(
      await run(workers([E]), expireAttendanceSelfie, {
        entityId: E,
        fileId: selfie,
        before: early,
      }),
    ).toEqual({ fileId: selfie, deleted: false });
    expect(
      await run(workers([E]), expireAttendanceSelfie, {
        entityId: E,
        fileId: receipt,
        before: later(),
      }),
    ).toEqual({ fileId: receipt, deleted: false });
    expect(
      await run(workers([E]), expireAttendanceSelfie, {
        entityId: E,
        fileId: selfie,
        before: later(),
      }),
    ).toEqual({ fileId: selfie, deleted: true });
    const [row] = await asMigrator(
      (m) =>
        m<
          { gone: boolean }[]
        >`select deleted_at is not null as gone from files where id = ${selfie}`,
    );
    expect(row?.gone).toBe(true);
  });
});

describe('a claim made again under its id', () => {
  const spend = (receiptFileId: string | null, extra: Record<string, unknown> = {}) => ({
    id: newId(),
    category: 'fuel',
    spentOn: '2026-03-02',
    amount: '640.50',
    description: 'Diesel for the site visit',
    receiptFileId,
    projectId: null,
    ...extra,
  });
  const DIFFER = { code: 'conflict', reason: 'expense_claim_lines_differ' };
  const linesOf = async (id: string) =>
    asMigrator(
      (m) => m<{ amount: string; description: string }[]>`
        select amount::text as amount, description from expense_lines
         where claim_id = ${id} order by description`,
    );

  it('answers the claim as it stands for the same spends, whatever their order or writing', async () => {
    const [diesel, tea] = [
      spend(await upload('expense_receipt', office.id)),
      spend(null, { amount: '100.00', description: 'Tea' }),
    ];
    const input = { id: newId(), entityId: E, lines: [diesel, tea] };
    const first = await run<ExpenseClaimDto>(office, createExpenseClaim, input);
    for (const lines of [
      [tea, diesel],
      [diesel, { ...tea, amount: '0100.00', description: ' Tea  ' }],
    ]) {
      expect(await run<ExpenseClaimDto>(office, createExpenseClaim, { ...input, lines })).toEqual(
        first,
      );
    }
    // An amount is written with its paise: `100` alone is no amount of the contract.
    expect(
      await failure(office, createExpenseClaim, { ...input, lines: [{ ...tea, amount: '100' }] }),
    ).toMatchObject({ code: 'validation_failed' });
    // Sent for approval since, it is still the claim that was made.
    const whole = {
      ...input,
      id: newId(),
      lines: [spend(await upload('expense_receipt', office.id))],
    };
    await run(office, createExpenseClaim, whole);
    await run(office, submitExpenseClaim, { id: whole.id, entityId: E });
    expect(await run(office, createExpenseClaim, whole)).toMatchObject({ state: 'submitted' });
    expect(await failure(office, createExpenseClaim, { ...whole, lines: [] })).toMatchObject(
      DIFFER,
    );
  });

  it('reads what was bought as it is written, never as a number', async () => {
    const pipe = spend(null, { description: '100.50' });
    const input = { id: newId(), entityId: E, lines: [pipe] };
    await run(office, createExpenseClaim, input);
    const other = [{ ...pipe, description: '100.5' }];
    expect(await failure(office, createExpenseClaim, { ...input, lines: other })).toMatchObject(
      DIFFER,
    );
    // And so does a change that began from the other wording, and one that only words it anew.
    const error: unknown = await run(office, updateExpenseClaim, {
      ...input,
      lines: [],
      seen: { lines: other },
    }).then(
      () => undefined,
      (e: unknown) => e,
    );
    const details = (error as { details: { reason: string; asRead: unknown } }).details;
    expect(details.reason).toBe('changed_since_read');
    // It says what stands, so that the next press can be right.
    expect(AsReadChange.parse(details.asRead)).toMatchObject({
      changed: ['lines'],
      by: { kind: 'self' },
      now: { lines: [{ id: pipe.id, description: '100.50' }] },
    });
    await run(office, updateExpenseClaim, { ...input, lines: other, seen: { lines: [pipe] } });
    expect(await linesOf(input.id)).toMatchObject([{ description: '100.5' }]);
  });

  it('is refused with other spends, a photo added among them, and stays as it was', async () => {
    const diesel = spend(null);
    const input = { id: newId(), entityId: E, lines: [diesel] };
    await run(office, createExpenseClaim, input);
    const { project } = await projectAt(OFFICE, engineer.id);
    const others: Record<string, unknown>[][] = [
      [],
      [diesel, spend(null, { description: 'Lunch' })],
      [{ ...diesel, id: newId() }],
      [{ ...diesel, amount: '640.05' }],
      [{ ...diesel, spentOn: '2026-03-03' }],
      [{ ...diesel, category: 'travel' }],
      [{ ...diesel, description: 'Diesel' }],
      [{ ...diesel, receiptFileId: await upload('expense_receipt', office.id) }],
      [{ ...diesel, projectId: project }],
    ];
    for (const lines of others) {
      expect(await failure(office, createExpenseClaim, { ...input, lines })).toMatchObject(DIFFER);
    }
    expect(await linesOf(input.id)).toEqual([
      { amount: '640.50', description: 'Diesel for the site visit' },
    ]);
  });
});

describe('a claim changed since the person began their change', () => {
  const spend = (description: string, amount: string, receiptFileId: string | null = null) => ({
    id: newId(),
    category: 'fuel',
    spentOn: '2026-03-02',
    amount,
    description,
    receiptFileId,
    projectId: null,
  });
  type Spend = ReturnType<typeof spend>;
  const change = (id: string, lines: Spend[], seen?: Spend[]) => ({
    id,
    entityId: E,
    lines,
    ...(seen === undefined ? {} : { seen: { lines: seen } }),
  });
  async function draft(...lines: Spend[]): Promise<string> {
    const id = newId();
    await run(office, createExpenseClaim, { id, entityId: E, lines });
    return id;
  }
  const spendsAt = async (id: string) =>
    (
      await asMigrator(
        (m) => m<{ description: string }[]>`
          select description from expense_lines where claim_id = ${id} order by description`,
      )
    ).map((r) => r.description);

  it('is refused with what stands now, by whom and when, and nothing of it is written', async () => {
    const [diesel, tea, hotel] = [
      spend('Diesel', '640.00'),
      spend('Tea', '90.00'),
      spend('Hotel', '500.00'),
    ];
    const id = await draft(diesel);
    // The website added a spend; the phone's change began before it.
    const website = await run<ExpenseClaimDto>(
      office,
      updateExpenseClaim,
      change(id, [diesel, hotel], [diesel]),
    );
    const error: unknown = await run(
      office,
      updateExpenseClaim,
      change(id, [diesel, tea], [diesel]),
    ).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: 'conflict' });
    const details = (error as { details: { reason: string; asRead: unknown } }).details;
    expect(details.reason).toBe('changed_since_read');
    const asRead = AsReadChange.parse(details.asRead);
    expect(asRead).toMatchObject({
      changed: ['lines'],
      by: { kind: 'self' },
      at: website.updatedAt,
    });
    const now = (asRead.now as { lines: Spend[] }).lines;
    expect(new Set(now.map((l) => l.id))).toEqual(new Set([diesel.id, hotel.id]));
    expect(await spendsAt(id)).toEqual(['Diesel', 'Hotel']);
    // Changed from what stands now, it goes.
    await run(office, updateExpenseClaim, change(id, [diesel, hotel, tea], now));
    expect(await spendsAt(id)).toEqual(['Diesel', 'Hotel', 'Tea']);
    // Neither the audit trail nor the refusal keeps an amount.
    expect(JSON.stringify((await auditOf(id)).map((r) => r.input))).not.toContain('640');
  });

  it('sees one photo added, one amount or one spend less, and not another order or writing', async () => {
    const [diesel, tea] = [spend('Diesel', '640.00'), spend('Tea', '90.00')];
    const id = await draft(diesel, tea);
    const later = [{ ...tea, description: 'Tea and biscuits' }];
    for (const seen of [
      [diesel],
      [diesel, { ...tea, amount: '90.10' }],
      [diesel, { ...tea, receiptFileId: await upload('expense_receipt', office.id) }],
      [],
    ]) {
      expect(await failure(office, updateExpenseClaim, change(id, later, seen))).toMatchObject({
        code: 'conflict',
        reason: 'changed_since_read',
      });
    }
    await run(
      office,
      updateExpenseClaim,
      change(id, later, [{ ...tea, amount: '090.00' }, diesel]),
    );
    expect(await spendsAt(id)).toEqual(['Tea and biscuits']);
    // Sent again with no trace of the first, the claim is as the person wants it already.
    await run(office, updateExpenseClaim, change(id, later, [diesel, tea]));
    expect(await spendsAt(id)).toEqual(['Tea and biscuits']);
  });

  it('is refused by its state first, once it was sent for approval', async () => {
    const diesel = spend('Diesel', '640.00', await upload('expense_receipt', office.id));
    const id = await draft(diesel);
    await run(office, submitExpenseClaim, { id, entityId: E });
    expect(await failure(office, updateExpenseClaim, change(id, [], []))).toMatchObject({
      code: 'conflict',
      reason: 'expense_claim_not_draft',
    });
  });

  it('writes over it, as before, from an app that does not say what it began from', async () => {
    const [diesel, tea, hotel] = [
      spend('Diesel', '640.00'),
      spend('Tea', '90.00'),
      spend('Hotel', '500.00'),
    ];
    const id = await draft(diesel);
    await run(office, updateExpenseClaim, change(id, [diesel, hotel]));
    await run(office, updateExpenseClaim, change(id, [diesel, tea]));
    expect(await spendsAt(id)).toEqual(['Diesel', 'Tea']);
  });

  it('is not sent for approval as another claim than the person saw', async () => {
    const receipt = async () => upload('expense_receipt', office.id);
    const [diesel, hotel] = [
      spend('Diesel', '640.00', await receipt()),
      spend('Hotel', '500.00', await receipt()),
    ];
    const id = await draft(diesel, hotel);
    const send = (seen: Spend[]) => ({ id, entityId: E, seen: { lines: seen } });
    // The website's page took a spend off after the phone last heard, and the person presses Send.
    const website = await run<ExpenseClaimDto>(
      office,
      updateExpenseClaim,
      change(id, [diesel], [diesel, hotel]),
    );
    const error: unknown = await run(office, submitExpenseClaim, send([diesel, hotel])).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: 'conflict' });
    const { reason, asRead } = (error as { details: { reason: string; asRead: unknown } }).details;
    expect(reason).toBe('changed_since_read');
    expect(AsReadChange.parse(asRead)).toMatchObject({
      changed: ['lines'],
      by: { kind: 'self' },
      at: website.updatedAt,
      now: { lines: [{ id: diesel.id }] },
    });
    expect((await auditOf(id)).map((r) => r.command)).not.toContain('finance.expense.claim.submit');
    // The one they have seen goes, and no amount of it is kept in the audit trail.
    expect(await run(office, submitExpenseClaim, send([diesel]))).toMatchObject({
      state: 'submitted',
      total: '640.00',
    });
    expect(JSON.stringify((await auditOf(id)).map((r) => r.input))).not.toContain('640');
    expect(await failure(office, submitExpenseClaim, send([diesel]))).toMatchObject({
      reason: 'expense_claim_transition_not_allowed',
    });
  });

  it('is sent as it was seen or not at all, when a change arrives at the same moment', async () => {
    for (let round = 0; round < 5; round += 1) {
      const [diesel, hotel] = [
        spend('Diesel', '640.00', await upload('expense_receipt', office.id)),
        spend('Hotel', '500.00', await upload('expense_receipt', office.id)),
      ];
      const id = await draft(diesel, hotel);
      const settled = await Promise.allSettled([
        run(office, submitExpenseClaim, { id, entityId: E, seen: { lines: [hotel, diesel] } }),
        run(office, updateExpenseClaim, change(id, [diesel], [diesel, hotel])),
      ]);
      const [sent, changed] = settled.map((r) => r.status === 'fulfilled');
      expect([sent, changed].filter(Boolean)).toHaveLength(1);
      expect(await spendsAt(id)).toEqual(sent === true ? ['Diesel', 'Hotel'] : ['Diesel']);
    }
  });

  it('takes one of two changes of the same claim that arrive at once', async () => {
    const diesel = spend('Diesel', '640.00');
    const id = await draft(diesel);
    const answers = await Promise.all(
      ['Tea', 'Hotel'].map((what) =>
        run(office, updateExpenseClaim, change(id, [diesel, spend(what, '90.00')], [diesel])).then(
          () => 'taken',
          (e: unknown) => (e as { details?: { reason?: string } }).details?.reason,
        ),
      ),
    );
    expect(answers.sort()).toEqual(['changed_since_read', 'taken']);
    expect(await spendsAt(id)).toHaveLength(2);
  });
});
