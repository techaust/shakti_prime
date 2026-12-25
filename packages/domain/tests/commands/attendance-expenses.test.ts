import {
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type AttendanceEventDto,
  type AttendanceSiteDto,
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
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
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

/** A confirmed order of a new customer with a site at `place`, its project, `engineer` on it. */
async function projectAt(place: { lat: number; lng: number } | null, assignee: string) {
  const [account, site, order, project] = [newId(), newId(), newId(), newId()];
  const team = await createTestTeam(E, 'f4 team');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', 'f4 suite customer', ${hr.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${account}, ${E}, ${hr.id}, ${team}, ${hr.id})`;
      await tx`insert into customer_sites (id, account_id, type, village, lat, lng, created_by)
        values (${site}, ${account}, 'borewell', 'f4 suite village', ${place?.lat ?? null},
                ${place?.lng ?? null}, ${hr.id})`;
      await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                 tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                 tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
        values (${order}, ${E}, ${`F4/SO/2098-99/${inLetters(order.slice(-6))}`}, '2098-99', ${account}, 'farm',
                ${site}, ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                now(), ${hr.id}, ${hr.id})`;
      await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                 segment, scheme, flow, created_by)
        values (${project}, ${E}, ${`F4/PRJ/2098-99/${inLetters(project.slice(-6))}`}, '2098-99', ${order},
                ${account}, ${site}, 'farmer_pumps', 'none', 'standard', ${hr.id})`;
      await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
        values (${newId()}, ${E}, ${project}, ${assignee}, ${hr.id})`;
    }),
  );
  return { project, site };
}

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

afterAll(closeDb);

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
