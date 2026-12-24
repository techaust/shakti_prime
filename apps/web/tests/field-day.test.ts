import {
  newId,
  STAFF_ROLE_KEYS,
  type StaffRoleKey,
  type SyncChange,
  type SyncCommandResult,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, closeDb, createTestUser } from '@shakti/db/testing';
import {
  completeMilestone,
  executeCommand,
  executeQuery,
  istCalendarDate,
  memoryFileStore,
  memoryKeyValue,
  memoryLogger,
  submitExpenseClaim,
  syncPull,
  updateExpenseClaim,
} from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FileRouteDeps } from '../src/files/routes';
import {
  fieldFixture,
  uploadFromPhone,
  type FieldFixture,
  type FieldJob,
} from './support/field-fixture';
import {
  fieldKeys,
  fieldMobileDeps,
  fieldSyncDeps,
  FieldPhone,
  signInPhone,
  type FieldKeys,
} from './support/field-phone';

// The person's own day on their phone (docs/runs/phase7/vs-field-2.md), through the real pull and
// push on Postgres: their own check-ins of today and yesterday in India, and nobody else's whoever
// they are at the office; why their own claim was turned down; and who, by name, marked a step done
// or changed a survey's answer. Company 2; company 1 is the other one. Check-ins and claims are
// written with the migrator connection but for the one the phone sends.

const E = 2;
const OTHER = 1;
const keyValue = memoryKeyValue();
const logger = memoryLogger();
const store = memoryFileStore();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const people: string[] = [];
let field: FieldKeys;
let fx: FieldFixture;

const deps = () => fieldSyncDeps(field, keyValue, logger);
const fileDeps = (): Omit<FileRouteDeps, 'presign' | 'complete'> => ({
  principal: () => Promise.resolve(undefined),
  mobile: fieldMobileDeps(field, keyValue, logger),
  keyValue,
  options: () => ({}),
  env: field.env as NodeJS.ProcessEnv,
});

/** Midnight in India as today began there; read at each use, so a run over midnight still holds. */
const today = () => Date.parse(`${istCalendarDate(new Date())}T00:00:00+05:30`);
const yesterday = () => today() - DAY;

interface Person {
  id: string;
  /** Their employee record in each company. */
  staff: Record<number, string>;
  phone: FieldPhone;
}

/** A person of the companies with a staff record in each (unless `staff` is false) and a phone. */
async function person(
  roleKey: StaffRoleKey,
  name: string,
  { entityIds = [E], staff = true } = {},
): Promise<Person> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey })),
    // The Executive, the General Manager and Accounts sign in with an authenticator app only.
    { name, twoFactorEnabled: true },
  );
  people.push(user.id);
  const records = Object.fromEntries(entityIds.map((entityId) => [entityId, newId()]));
  if (staff) {
    for (const entityId of entityIds) {
      await asMigrator(
        (m) => m`insert into employees (id, entity_id, user_id, name, joined_on, created_by)
          values (${records[entityId] ?? ''}, ${entityId}, ${user.id}, ${name}, '2030-01-01',
                  ${fx.office.id})`,
      );
    }
  }
  const signedIn = await signInPhone(field, { userId: user.id, roleKey, entityIds });
  return { id: user.id, staff: records, phone: new FieldPhone(signedIn, deps) };
}

/** A check-in the office holds of the person at `at`, with a place and a selfie. */
async function checkedIn(
  of: Person,
  at: number,
  entityId = E,
  projectId?: string,
  siteId = newId(),
) {
  const id = newId();
  const selfie = newId();
  const when = new Date(at);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                 sha256, status, created_by)
        values (${selfie}, ${entityId}, 'attendance_selfie', 'field-day', ${`field-day/${selfie}`},
                'selfie.jpg', 'image/jpeg', 1, ${'a'.repeat(64)}, 'ready', ${of.id})`;
      await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                 lng, accuracy_m, distance_m, within_geofence, needs_review, project_id,
                 customer_site_id, selfie_file_id, created_by)
        values (${id}, ${entityId}, ${of.staff[entityId] ?? ''},
                ${projectId === undefined ? 'office_in' : 'site_in'}, ${when}, 26.4508, 74.6399, 12,
                431, false, true, ${projectId ?? null},
                ${projectId === undefined ? null : siteId}, ${selfie}, ${of.id})`;
    }),
  );
  return id;
}

/** A claim the office turned down, or a draft of the person's. */
async function claimOf(of: Person, reason: string | null) {
  const id = newId();
  const sent = reason === null ? null : new Date(Date.now() - 2 * 60 * MINUTE);
  const by = reason === null ? null : fx.office.id;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                 rejected_by, rejected_at, rejection_reason, created_by)
        values (${id}, ${E}, ${of.staff[E] ?? ''}, ${reason === null ? 'draft' : 'rejected'}, 410.00,
                ${sent}, ${by}, ${sent}, ${reason}, ${of.id})`;
    }),
  );
  return id;
}

const idsOf = (changes: readonly SyncChange[], collection: string) =>
  changes
    .filter((c) => c.collection === collection && c.op === 'upsert')
    .map((c) => c.id)
    .sort();
const recordOf = (changes: readonly SyncChange[], id: string) => {
  const change = changes.find((c) => c.id === id && c.op === 'upsert');
  return change?.op === 'upsert' ? change.record : undefined;
};
const checkInsOf = async (of: Person) => idsOf(await of.phone.pull(), 'attendance_events');

beforeAll(async () => {
  field = await fieldKeys();
  fx = await fieldFixture('01990000-0000-7000-8000-0000f7', E);
});

afterAll(async () => {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`delete from attendance_events where created_by = any(${people}::uuid[])`;
      await tx`delete from expense_claims where created_by = any(${people}::uuid[])`;
      await tx`delete from files where bucket = 'field-day'`;
    }),
  );
  await fx.remove();
  await closeOutboxDb();
  await closeAuthDb();
  await closeDb();
});

describe("a person's own check-ins", () => {
  it('are those of today and yesterday in India, from midnight on, and none before', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    await checkedIn(engineer, yesterday() - 1);
    const mine = [
      await checkedIn(engineer, yesterday()),
      await checkedIn(engineer, today() - 1),
      await checkedIn(engineer, today()),
    ].sort();
    expect(await checkInsOf(engineer)).toEqual(mine);
  });

  it('say when, whether in or out, and where, and never the photo, the place or the distance', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    const job = await fx.job({ assignees: [engineer.id], steps: ['survey'] });
    const at = today();
    const office = await checkedIn(engineer, at);
    const siteId = newId();
    const site = await checkedIn(engineer, at + 1, E, job.id, siteId);
    const changes = await engineer.phone.pull();
    // The two whole, so nothing else of a check-in can go with them. The site of that job is named
    // by its id, which a check-out from there names too; never where it is.
    const sent = (id: string, type: string, occurredAt: number, job: object) => ({
      op: 'upsert',
      collection: 'attendance_events',
      id,
      updatedAt: expect.stringMatching(/^[-0-9T:.]+Z$/) as string,
      record: {
        entityId: E,
        type,
        occurredAt: new Date(occurredAt).toISOString(),
        attendanceSiteId: null,
        ...job,
      },
    });
    expect(changes.filter((c) => c.collection === 'attendance_events')).toEqual([
      sent(office, 'office_in', at, { projectId: null, siteId: null }),
      sent(site, 'site_in', at + 1, { projectId: job.id, siteId }),
    ]);
  });

  it("are never a colleague's or another company's, even for those who may read them at the office", async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    const colleague = await person('field_engineer', 'Day Colleague');
    const outsider = await person('field_engineer', 'Day Outsider', { entityIds: [OTHER] });
    const mine = await checkedIn(engineer, today());
    const theirs = await checkedIn(colleague, today());
    const others = await checkedIn(outsider, today(), OTHER);
    expect(await checkInsOf(engineer)).toEqual([mine]);
    expect(await checkInsOf(colleague)).toEqual([theirs]);
    expect(await checkInsOf(outsider)).toEqual([others]);
    // These read the company's check-ins on the website; HR is in
    // packages/domain/tests/commands/attendance-expenses.test.ts.
    for (const roleKey of ['general_manager', 'executive'] as const) {
      const reader = await person(roleKey, `Day ${roleKey}`, { entityIds: [E, OTHER] });
      expect(await checkInsOf(reader)).toEqual([]);
      const own = await checkedIn(reader, today());
      expect(await checkInsOf(reader)).toEqual([own]);
    }
  });

  it('are those of each company the person is staff of, and none of one they left', async () => {
    const both = await person('field_engineer', 'Day Both', { entityIds: [E, OTHER] });
    const mine = [await checkedIn(both, today()), await checkedIn(both, today() + 1, OTHER)].sort();
    expect(await checkInsOf(both)).toEqual(mine);
    // A phone signed in for one company of the two is sent that company's only.
    const one = await signInPhone(field, {
      userId: both.id,
      roleKey: 'field_engineer',
      entityIds: [E],
    });
    await asMigrator(
      (m) => m`delete from user_entity_roles where user_id = ${both.id} and entity_id = ${OTHER}`,
    );
    const changes = await new FieldPhone(one, deps).pull();
    expect(idsOf(changes, 'attendance_events')).toHaveLength(1);
    expect(changes.every((c) => c.op !== 'upsert' || c.record.entityId !== OTHER)).toBe(true);
  });

  it('are none for a person with no staff record', async () => {
    const nobody = await person('field_engineer', 'Day Nobody', { staff: false });
    await checkedIn(await person('field_engineer', 'Day Engineer'), today());
    expect(await checkInsOf(nobody)).toEqual([]);
  });

  it('are the same on both pools', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    const mine = await checkedIn(engineer, today());
    for (const pool of ['app_user', 'reader'] as const) {
      const page = await executeQuery(
        engineer.phone.phone.principal,
        { entityIds: [E] },
        syncPull({ limit: 1000, cursorKey: new Uint8Array(32) }),
        { name: 'fieldDayPull', pool },
      );
      if (page.kind !== 'changes') throw new Error('no changes');
      expect(idsOf(page.response.changes, 'attendance_events')).toEqual([mine]);
    }
  });

  it('come back once sent, also one made yesterday and sent today, after the phone’s last pull', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    expect(await checkInsOf(engineer)).toEqual([]);
    const id = newId();
    const at = new Date(yesterday() + 5 * 60 * MINUTE);
    const selfieFileId = await uploadFromPhone(engineer.phone.phone, fileDeps(), store, {
      entityId: E,
      purpose: 'attendance_selfie',
    });
    engineer.phone.record(
      'hr.attendance.check_in',
      id,
      { id, entityId: E, type: 'office_in', at: at.toISOString(), selfieFileId },
      at,
    );
    const { results } = await engineer.phone.push();
    expect(results.map((r) => r.status)).toEqual(['applied']);
    const changes = await engineer.phone.pull();
    expect(recordOf(changes, id)).toMatchObject({ occurredAt: at.toISOString() });
    // Sent as a change to what the phone holds, not by loading everything again.
    expect(engineer.phone.reloads).toBe(0);
  });

  it('leave the phone when their day is past, by a full round', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    const old = await checkedIn(engineer, yesterday());
    const recent = await checkedIn(engineer, today());
    expect(await checkInsOf(engineer)).toEqual([old, recent].sort());
    // As a midnight does: the check-in is now of the day before yesterday.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update attendance_events set occurred_at = occurred_at - interval '1 day'
          where id = ${old}`;
      }),
    );
    expect(await checkInsOf(engineer)).toEqual([recent]);
    expect(engineer.phone.reloads).toBe(1);
    expect(engineer.phone.held.has(`attendance_events:${old}`)).toBe(false);
  });
});

describe('a sync, for every staff role', () => {
  /** The roles that read projects (packages/db/seeds/role-permissions.ts). */
  const READ_PROJECTS = [
    'executive',
    'general_manager',
    'tele_caller_lc',
    'project_manager',
    'field_engineer',
    'accounts',
  ];
  const OF_A_JOB = [
    'projects',
    'project_milestones',
    'customer_sites',
    'schedule_slots',
    'checklists',
    'qc_inspections',
    'surveys',
    'survey_photos',
    'material_issues',
  ];

  // Every staff role may check in, so every one syncs. Each is put on a job with a visit, a survey
  // and a delivery: a role that does not read projects is sent nothing of it, on or off the job.
  for (const roleKey of STAFF_ROLE_KEYS) {
    const reads = READ_PROJECTS.includes(roleKey);
    it(`${roleKey}: their own check-in, and ${reads ? 'the job they are on' : 'nothing of a job'}`, async () => {
      const staff = await person(roleKey, `Day ${roleKey}`);
      const job = await fx.job({ assignees: [staff.id], steps: ['survey', fx.qcStep] });
      const visit = await fx.visit(job, 'survey', staff.id, 'confirmed');
      const survey = await fx.survey(job, staff.id);
      const delivery = await fx.inTransit(job);
      const own = await checkedIn(staff, today());
      const changes = await staff.phone.pull();
      expect(idsOf(changes, 'attendance_events')).toEqual([own]);
      expect(idsOf(changes, 'reference')).not.toEqual([]);
      if (reads) {
        expect(idsOf(changes, 'projects')).toEqual([job.id]);
        expect(idsOf(changes, 'customer_sites')).toEqual([job.siteId]);
        expect(idsOf(changes, 'schedule_slots')).toEqual([visit]);
        expect(idsOf(changes, 'surveys')).toEqual([survey]);
      } else {
        for (const collection of OF_A_JOB) expect(idsOf(changes, collection)).toEqual([]);
        const sent = JSON.stringify(changes);
        for (const id of [
          job.id,
          job.siteId,
          job.accountId,
          job.orderId,
          visit,
          survey,
          delivery,
        ]) {
          expect(sent).not.toContain(id);
        }
        expect(sent).not.toContain('g4 field');
        expect(sent).not.toContain('G4/PRJ');
      }
      // And the next round is a change, not everything again.
      await staff.phone.pull();
      expect(staff.phone.reloads).toBe(0);
    });
  }

  it('refuses the step of a job from someone who does not read projects, and says nothing of it', async () => {
    const hr = await person('hr_admin', 'Day hr_admin');
    const job = await fx.job({ assignees: [hr.id], steps: ['step_1'] });
    hr.phone.record(
      'projects.milestone.complete',
      job.steps.step_1 ?? '',
      { entityId: E, projectId: job.id, milestoneKey: 'step_1' },
      new Date(),
    );
    const { results } = await hr.phone.push();
    expect(results[0]).toMatchObject({ status: 'rejected', error: { code: 'forbidden' } });
    expect(JSON.stringify(results)).not.toContain('g4 field');
  });
});

describe('why a claim was turned down', () => {
  it('goes to the person whose claim it is, and to nobody else', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    const colleague = await person('field_engineer', 'Day Colleague');
    const reason = 'The bill is of another month.';
    const turnedDown = await claimOf(engineer, reason);
    const draft = await claimOf(engineer, null);
    const changes = await engineer.phone.pull();
    expect(recordOf(changes, turnedDown)).toMatchObject({
      state: 'rejected',
      rejectionReason: reason,
    });
    expect(recordOf(changes, draft)).toMatchObject({ state: 'draft', rejectionReason: null });
    for (const reader of [colleague, await person('accounts', 'Day Accounts')]) {
      const theirs = await reader.phone.pull();
      expect(idsOf(theirs, 'expense_claims')).toEqual([]);
      expect(JSON.stringify(theirs)).not.toContain(reason);
    }
  });
});

describe('who changed it at the office', () => {
  it('names who marked a step done, in the pull and in the answer to a late one', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    const stranger = await person('field_engineer', 'Day Stranger');
    const job = await fx.job({ assignees: [engineer.id], steps: ['step_1', 'step_2'] });
    await executeCommand(fx.office, { entityIds: [E] }, completeMilestone, {
      entityId: E,
      projectId: job.id,
      milestoneKey: 'step_1',
    });
    const changes = await engineer.phone.pull();
    expect(recordOf(changes, job.steps.step_1 ?? '')).toMatchObject({
      doneBy: fx.office.id,
      doneByName: 'G4 field office',
    });
    expect(recordOf(changes, job.steps.step_2 ?? '')).toMatchObject({
      doneBy: null,
      doneByName: null,
    });
    engineer.phone.record(
      'projects.milestone.complete',
      job.steps.step_1 ?? '',
      { entityId: E, projectId: job.id, milestoneKey: 'step_1' },
      new Date(),
    );
    const { results } = await engineer.phone.push();
    expect(results[0]).toMatchObject({
      status: 'conflict',
      server: { state: 'done', doneByName: 'G4 field office' },
    });
    // Someone not on the job is sent neither the step nor the name.
    expect(JSON.stringify(await stranger.phone.pull())).not.toContain('G4 field office');
  });

  it('names who last changed each answer of a survey, field by field', async () => {
    const engineer = await person('field_engineer', 'Day Engineer');
    const colleague = await person('field_engineer', 'Day Colleague');
    const job = await fx.job({ assignees: [engineer.id, colleague.id], steps: ['survey'] });
    const surveyId = await fx.survey(job, engineer.id);
    const save = (of: Person, answers: Record<string, unknown>, at: Date) =>
      of.phone.record(
        'projects.survey.save',
        surveyId,
        {
          entityId: E,
          projectId: job.id,
          surveyId,
          answers,
          editedAt: Object.fromEntries(Object.keys(answers).map((k) => [k, at.toISOString()])),
        },
        at,
      );
    const untouched = await engineer.phone.pull();
    expect(recordOf(untouched, surveyId)).toMatchObject({ answeredAt: {}, answeredBy: {} });

    save(colleague, { staticLevelM: 41 }, new Date());
    await colleague.phone.push();
    save(
      engineer,
      { staticLevelM: 40, pumpType: 'submersible' },
      new Date(Date.now() - 30 * MINUTE),
    );
    const { results } = await engineer.phone.push();
    const names = { staticLevelM: 'Day Colleague', pumpType: 'Day Engineer' };
    expect(results[0]).toMatchObject({
      status: 'conflict',
      reason: 'field_newer_on_server',
      fields: ['staticLevelM'],
      server: { answers: { staticLevelM: 41 }, answeredBy: names },
    });
    const record = recordOf(await engineer.phone.pull(), surveyId);
    expect(record?.answeredBy).toEqual(names);
    expect(Object.keys(record?.answeredAt ?? {}).sort()).toEqual(Object.keys(names).sort());
  });
});

// What a person did with no signal is the truth of their day (docs/runs/phase7/fu-field-server.md):
// the office takes it or says in its own words why not, whatever changed there meanwhile, however
// often it is sent and from whichever of their phones.
describe('what the phone truly says', () => {
  /** The person's other phone, signed in as well. */
  async function otherPhone(of: Person): Promise<FieldPhone> {
    const signedIn = await signInPhone(field, {
      userId: of.id,
      roleKey: 'field_engineer',
      entityIds: [E],
    });
    return new FieldPhone(signedIn, deps);
  }

  /** A check-in or check-out made at the job `minutesAgo` by the office's clock; sent later. */
  async function atJob(
    phone: FieldPhone,
    type: 'site_in' | 'site_out',
    visit: { projectId: string; siteId?: string },
    minutesAgo: number,
    extra: Record<string, unknown> = {},
  ): Promise<string> {
    const id = newId();
    const at = new Date(Date.now() - minutesAgo * MINUTE);
    const selfieFileId = await uploadFromPhone(phone.phone, fileDeps(), store, {
      entityId: E,
      purpose: 'attendance_selfie',
    });
    phone.record(
      'hr.attendance.check_in',
      id,
      {
        id,
        entityId: E,
        type,
        at: at.toISOString(),
        geo: { lat: 26.4508, lng: 74.6399, accuracyM: 12 },
        selfieFileId,
        ...visit,
        ...extra,
      },
      at,
    );
    return id;
  }

  const said = (results: readonly SyncCommandResult[]) =>
    results.map((r) =>
      r.status === 'rejected'
        ? r.error.reason
        : r.status === 'conflict'
          ? `${r.reason}:${(r.fields ?? []).join()}`
          : r.status,
    );
  const push = async (phone: FieldPhone, options?: Parameters<FieldPhone['push']>[0]) =>
    said((await phone.push(options)).results);

  const siteLeft = (job: FieldJob) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`update projects set site_id = null where id = ${job.id}`;
      }),
    );
  const checkInsAt = (job: FieldJob) =>
    asMigrator(
      (m) => m<
        { id: string; type: string; site: string | null; metres: number | null; review: boolean }[]
      >`
        select id, type, customer_site_id as site, distance_m as metres, needs_review as review
          from attendance_events where project_id = ${job.id} order by occurred_at, id`,
    );

  describe('a check-in at a job with no site', () => {
    it('is taken once with the job alone, its answer lost, and comes back to both phones', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const job = await fx.job({ assignees: [engineer.id], steps: ['survey'] });
      await siteLeft(job);
      const second = await otherPhone(engineer);
      expect(recordOf(await engineer.phone.pull(), job.id)).toMatchObject({ siteId: null });
      const visit = { projectId: job.id };
      const came = await atJob(engineer.phone, 'site_in', visit, 2);
      const left = await atJob(engineer.phone, 'site_out', visit, 1);
      expect(await push(engineer.phone, { loseAnswerOf: [1] })).toEqual(['replayed', 'replayed']);
      expect(await checkInsAt(job)).toEqual([
        { id: came, type: 'site_in', site: null, metres: null, review: true },
        { id: left, type: 'site_out', site: null, metres: null, review: true },
      ]);
      for (const phone of [engineer.phone, second]) {
        const changes = await phone.pull();
        for (const id of [came, left]) {
          expect(recordOf(changes, id)).toMatchObject({ projectId: job.id, siteId: null });
        }
      }
    });

    it('is taken at the office’s time from a phone two days behind, whose own time is kept beside it', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const job = await fx.job({ assignees: [engineer.id], steps: ['survey'] });
      await siteLeft(job);
      const deviceAt = new Date(Date.now() - 2 * DAY).toISOString();
      const id = await atJob(engineer.phone, 'site_in', { projectId: job.id }, 1, { deviceAt });
      expect(await push(engineer.phone)).toEqual(['applied']);
      const record = recordOf(await engineer.phone.pull(), id);
      expect(Date.now() - Date.parse(String(record?.occurredAt))).toBeLessThan(10 * MINUTE);
    });

    it('is kept with the site the office entered before it arrived, for review, and nothing is lost', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const job = await fx.job({ assignees: [engineer.id], steps: ['survey'] });
      await siteLeft(job);
      await engineer.phone.pull();
      const visit = { projectId: job.id };
      const came = await atJob(engineer.phone, 'site_in', visit, 3);
      await asMigrator((m) =>
        m.begin(async (tx) => {
          await tx`set local session_replication_role = replica`;
          await tx`update projects set site_id = ${job.siteId} where id = ${job.id}`;
        }),
      );
      expect(await push(engineer.phone, { loseAnswerOf: [1] })).toEqual(['replayed']);
      // The phone, which has heard of no site, leaves the job it is off by now.
      await fx.unassign(job, engineer.id);
      const left = await atJob(engineer.phone, 'site_out', visit, 1);
      expect(await push(engineer.phone)).toEqual(['applied']);
      expect(await checkInsAt(job)).toEqual([
        { id: came, type: 'site_in', site: job.siteId, metres: null, review: true },
        { id: left, type: 'site_out', site: job.siteId, metres: null, review: true },
      ]);
    });

    it('is refused in words of its own off the job', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const colleague = await person('field_engineer', 'Day Colleague');
      const bare = await fx.job({ assignees: [colleague.id], steps: ['survey'] });
      await siteLeft(bare);
      await atJob(engineer.phone, 'site_in', { projectId: bare.id }, 1);
      expect(await push(engineer.phone)).toEqual(['attendance_visit_missing']);
      expect(await checkInsAt(bare)).toEqual([]);
    });
  });

  describe('a check-out of somebody taken off the job', () => {
    it('is taken once from the phone that has not heard yet, and no second one from the other', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const job = await fx.job({ assignees: [engineer.id], steps: ['survey'] });
      const visit = { projectId: job.id, siteId: job.siteId };
      const second = await otherPhone(engineer);
      await engineer.phone.pull();
      const came = await atJob(engineer.phone, 'site_in', visit, 4);
      expect(await push(engineer.phone)).toEqual(['applied']);
      await second.pull();
      await fx.unassign(job, engineer.id);
      const left = await atJob(engineer.phone, 'site_out', visit, 2);
      await atJob(second, 'site_out', visit, 1);
      expect(await push(engineer.phone, { loseAnswerOf: [1] })).toEqual(['replayed']);
      expect(await push(second)).toEqual(['attendance_not_checked_in']);
      await atJob(second, 'site_in', visit, 0);
      expect(await push(second)).toEqual(['attendance_visit_missing']);
      expect((await checkInsAt(job)).map((c) => c.id)).toEqual([came, left]);
      // Their own check-ins come back, the job they are off does not.
      const changes = await second.pull();
      expect(idsOf(changes, 'attendance_events')).toEqual([came, left].sort());
      expect(second.held.has(`projects:${job.id}`)).toBe(false);
    });

    it('waits for its check-in when it arrives first, and is taken when it is sent again', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const job = await fx.job({ assignees: [engineer.id], steps: ['survey'] });
      const visit = { projectId: job.id, siteId: job.siteId };
      const second = await otherPhone(engineer);
      await atJob(engineer.phone, 'site_in', visit, 30);
      expect(await push(engineer.phone)).toEqual(['applied']);
      await fx.unassign(job, engineer.id);
      // The phone's clock was put back a day before the person left: the time stands, for review.
      const left = await atJob(second, 'site_out', visit, 24 * 60);
      expect(await push(second)).toEqual(['applied']);
      expect((await checkInsAt(job)).find((c) => c.id === left)).toMatchObject({ review: true });
      await atJob(engineer.phone, 'site_out', visit, 1);
      expect(await push(engineer.phone)).toEqual(['attendance_not_checked_in']);

      const later = await fx.job({ assignees: [engineer.id], steps: ['survey'] });
      const there = { projectId: later.id, siteId: later.siteId };
      await fx.unassign(later, engineer.id);
      const out = await atJob(second, 'site_out', there, 1);
      const [command] = second.outbox;
      expect(await push(second)).toEqual(['attendance_not_checked_in']);
      await fx.assign(later, engineer.id);
      await atJob(engineer.phone, 'site_in', there, 10);
      expect(await push(engineer.phone)).toEqual(['applied']);
      await fx.unassign(later, engineer.id);
      second.record('hr.attendance.check_in', out, command?.input ?? {}, new Date());
      expect(await push(second)).toEqual(['applied']);
    });
  });

  describe('a claim', () => {
    const spend = (description: string, amount = '640.00') => ({
      id: newId(),
      category: 'fuel' as const,
      spentOn: '2026-03-02',
      amount,
      description,
      receiptFileId: null as string | null,
      projectId: null,
    });
    type Spend = ReturnType<typeof spend>;
    const save = (
      phone: FieldPhone,
      step: 'create' | 'update',
      id: string,
      lines: Spend[],
      seen?: Spend[],
      at = new Date(),
    ) =>
      phone.record(
        `finance.expense.claim.${step}`,
        id,
        { id, entityId: E, lines, ...(seen === undefined ? {} : { seen: { lines: seen } }) },
        at,
      );
    const onWebsite = (of: Person, id: string, lines: Spend[], seen?: Spend[]) =>
      executeCommand(of.phone.phone.principal, { entityIds: [E] }, updateExpenseClaim, {
        id,
        entityId: E,
        lines,
        ...(seen === undefined ? {} : { seen: { lines: seen } }),
      });
    /** What the office has of the claim, as the phone is sent it. */
    const held = (phone: FieldPhone, id: string) => {
      const record = phone.held.get(`expense_claims:${id}`) as { lines: Spend[] } | undefined;
      return (record?.lines ?? []).map((l) => ({
        id: l.id,
        category: l.category,
        spentOn: l.spentOn,
        amount: l.amount,
        description: l.description,
        receiptFileId: l.receiptFileId,
        projectId: l.projectId,
      }));
    };
    const words = (lines: readonly { description: string }[]) =>
      lines.map((l) => l.description).sort();

    it('made again with other spends is set beside the one the office has, and changes nothing', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const [diesel, lunch] = [spend('Diesel'), spend('Lunch', '180.00')];
      const id = newId();
      save(engineer.phone, 'create', id, [diesel]);
      expect(await push(engineer.phone, { loseAnswerOf: [1] })).toEqual(['replayed']);
      // The same claim under a new key, as a phone that lost all trace of the first would send it.
      save(engineer.phone, 'create', id, [diesel]);
      expect(await push(engineer.phone)).toEqual(['applied']);
      save(engineer.phone, 'create', id, [diesel, lunch]);
      save(engineer.phone, 'update', id, [diesel, lunch]);
      const { results } = await engineer.phone.push();
      expect(said(results)).toEqual(['field_newer_on_server:lines', 'held']);
      const [first] = results;
      expect(first?.status === 'conflict' ? first.server : null).toMatchObject({
        state: 'draft',
        total: '640.00',
        lines: [{ id: diesel.id }],
      });
      await engineer.phone.pull();
      expect(words(held(engineer.phone, id))).toEqual(['Diesel']);
    });

    it('changed on the website before the push is not written over, and goes once chosen', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const [diesel, tea, hotel] = [
        spend('Diesel'),
        spend('Tea', '90.00'),
        spend('Hotel', '500.00'),
      ];
      const id = newId();
      save(engineer.phone, 'create', id, [diesel]);
      await engineer.phone.push();
      await engineer.phone.pull();
      const seen = held(engineer.phone, id);
      // The pull is done; the website's change comes before the push.
      await onWebsite(engineer, id, [diesel, hotel], [diesel]);
      // The phone's clock runs a day ahead: what each of the two began from decides, not a time.
      save(engineer.phone, 'update', id, [diesel, tea], seen, new Date(Date.now() + DAY));
      engineer.phone.record('finance.expense.claim.submit', id, { id, entityId: E }, new Date());
      const { results } = await engineer.phone.push();
      expect(said(results)).toEqual(['field_newer_on_server:lines', 'held']);
      const [answer] = results;
      const office = (answer?.status === 'conflict' ? answer.server : null) as {
        lines: Spend[];
      } | null;
      expect(words(office?.lines ?? [])).toEqual(['Diesel', 'Hotel']);
      await engineer.phone.pull();
      const now = held(engineer.phone, id);
      expect(words(now)).toEqual(['Diesel', 'Hotel']);
      // The person has seen both, and theirs is right.
      save(engineer.phone, 'update', id, [diesel, tea], now);
      expect(await push(engineer.phone, { loseAnswerOf: [1] })).toEqual(['replayed']);
      await engineer.phone.pull();
      expect(words(held(engineer.phone, id))).toEqual(['Diesel', 'Tea']);
    });

    it('sent for approval is the one the person saw, whatever the website saved between', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const receipt = () =>
        uploadFromPhone(engineer.phone.phone, fileDeps(), store, {
          entityId: E,
          purpose: 'expense_receipt',
        });
      const diesel = { ...spend('Diesel'), receiptFileId: await receipt() };
      const road = { ...spend('Hotel on the road', '1800.00'), receiptFileId: await receipt() };
      const id = newId();
      save(engineer.phone, 'create', id, [diesel, road]);
      await engineer.phone.push();
      // The website's page, open since the morning, takes the spend of the road off again.
      await onWebsite(engineer, id, [diesel]);
      const submit = (lines: Spend[]) =>
        engineer.phone.record(
          'finance.expense.claim.submit',
          id,
          { id, entityId: E, seen: { lines } },
          new Date(),
        );
      submit([diesel, road]);
      const { results } = await engineer.phone.push();
      expect(said(results)).toEqual(['field_newer_on_server:lines']);
      expect(results[0]?.status === 'conflict' ? results[0].server : null).toMatchObject({
        state: 'draft',
        total: '640.00',
      });
      // They keep theirs: it is changed from what the office has, and then sent.
      await engineer.phone.pull();
      save(engineer.phone, 'update', id, [diesel, road], held(engineer.phone, id));
      submit([road, diesel]);
      expect(await push(engineer.phone, { loseAnswerOf: [1] })).toEqual(['replayed', 'replayed']);
      await engineer.phone.pull();
      expect(engineer.phone.held.get(`expense_claims:${id}`)).toMatchObject({
        state: 'submitted',
        total: '2440.00',
      });
    });

    it('whose change was answered and lost is not made twice, nor over what came after', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const [diesel, tea, hotel] = [
        spend('Diesel'),
        spend('Tea', '90.00'),
        spend('Hotel', '500.00'),
      ];
      const id = newId();
      save(engineer.phone, 'create', id, [diesel]);
      await engineer.phone.push();
      const command = save(engineer.phone, 'update', id, [diesel, tea], [diesel]);
      await engineer.phone.push();
      await onWebsite(engineer, id, [diesel, tea, hotel], [tea, diesel]);
      engineer.phone.outbox.push(command);
      expect(await push(engineer.phone)).toEqual(['replayed']);
      await engineer.phone.pull();
      expect(words(held(engineer.phone, id))).toEqual(['Diesel', 'Hotel', 'Tea']);
    });

    it('changed on two phones is a choice on the second', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const second = await otherPhone(engineer);
      const [diesel, tea, hotel] = [
        spend('Diesel'),
        spend('Tea', '90.00'),
        spend('Hotel', '500.00'),
      ];
      const id = newId();
      save(engineer.phone, 'create', id, [diesel]);
      await engineer.phone.push();
      await second.pull();
      save(engineer.phone, 'update', id, [diesel, tea], [diesel]);
      save(engineer.phone, 'update', id, [diesel, tea, hotel], [diesel, tea]);
      save(second, 'update', id, [], held(second, id));
      expect(await push(engineer.phone)).toEqual(['applied', 'applied']);
      expect(await push(second)).toEqual(['field_newer_on_server:lines']);
      await second.pull();
      expect(words(held(second, id))).toEqual(['Diesel', 'Hotel', 'Tea']);
    });

    it('sent for approval from the website is past any change, and says so', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const id = newId();
      const receiptFileId = await uploadFromPhone(engineer.phone.phone, fileDeps(), store, {
        entityId: E,
        purpose: 'expense_receipt',
      });
      const diesel = { ...spend('Diesel'), receiptFileId };
      save(engineer.phone, 'create', id, [diesel]);
      await engineer.phone.push();
      await executeCommand(engineer.phone.phone.principal, { entityIds: [E] }, submitExpenseClaim, {
        id,
        entityId: E,
      });
      save(engineer.phone, 'update', id, [], [diesel]);
      expect(await push(engineer.phone)).toEqual(['state_changed:']);
      save(engineer.phone, 'create', id, []);
      expect(await push(engineer.phone)).toEqual(['state_changed:']);
    });

    it('from an app that does not say what it began from is written over, as before', async () => {
      const engineer = await person('field_engineer', 'Day Engineer');
      const [diesel, tea, hotel] = [
        spend('Diesel'),
        spend('Tea', '90.00'),
        spend('Hotel', '500.00'),
      ];
      const id = newId();
      save(engineer.phone, 'create', id, [diesel]);
      await engineer.phone.push();
      await onWebsite(engineer, id, [diesel, hotel]);
      save(engineer.phone, 'update', id, [diesel, tea]);
      expect(await push(engineer.phone)).toEqual(['applied']);
      await engineer.phone.pull();
      expect(words(held(engineer.phone, id))).toEqual(['Diesel', 'Tea']);
    });
  });
});
