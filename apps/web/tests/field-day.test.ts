import { newId, STAFF_ROLE_KEYS, type StaffRoleKey, type SyncChange } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  clearOf,
  closeDb,
  createTestUser,
  INDIA_MIDNIGHT,
} from '@shakti/db/testing';
import {
  completeMilestone,
  executeCommand,
  executeQuery,
  istCalendarDate,
  memoryFileStore,
  memoryKeyValue,
  memoryLogger,
  syncPull,
} from '@shakti/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FileRouteDeps } from '../src/files/routes';
import { fieldFixture, uploadFromPhone, type FieldFixture } from './support/field-fixture';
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

/** Midnight in India as today began there. */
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
  // A test makes its rows by a day and the server reads them by that day.
  beforeEach(() => clearOf(INDIA_MIDNIGHT));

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
