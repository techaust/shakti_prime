import { newId, type SyncCommandResult } from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, asOutboxPublisher, closeDb } from '@shakti/db/testing';
import {
  cancelSlot,
  executeCommand,
  holdProject,
  memoryFileStore,
  memoryKeyValue,
  memoryLogger,
  resumeProject,
  saveSurvey,
  WORKSHOP_DEFAULTS,
  istCalendarDate,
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
  type RecordedCommand,
} from './support/field-phone';
import { visitShown } from './support/visit-shown';

// G4's scripted sync test (docs/runs/phase4/g4-phase4-exit.md point 2; ROADMAP §6's "sync
// conflict cases exercised"; PRD FLD-02), through the real routes on Postgres: two Field
// Engineers' phones, played by the scripted client in support/field-phone.ts, work offline for
// the workshop's offline days while the office puts a project on hold, edits a survey field and
// takes one of them off a project; then each reconnects and pushes, a batch's answer is lost and
// sent again, and every command is answered once, nothing doubled or lost. The short stock
// movement is proved one level down (packages/domain's phase4-sweep.test.ts, point 2's fallback):
// no command a phone pushes moves stock yet. Company 2.

const E = 2;
const DAY = 24 * 60 * 60 * 1000;
const keyValue = memoryKeyValue();
const logger = memoryLogger();
const store = memoryFileStore('memory');
let field: FieldKeys;
let fx: FieldFixture;

afterAll(async () => {
  // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
  // leave the company, and are never removed themselves: the audit trail names them.
  await asMigrator(
    (m) => m`delete from user_entity_roles where entity_id = ${E} and user_id in
               (select id from users where name in ('G4 sync engineer one', 'G4 sync engineer two'))`,
  );
  await (fx as FieldFixture | undefined)?.remove();
  await closeOutboxDb();
  await closeAuthDb();
  await closeDb();
});

beforeAll(async () => {
  field = await fieldKeys();
  fx = await fieldFixture('01990000-0000-7000-8000-0000e6', E);
});

const syncDeps = () => fieldSyncDeps(field, keyValue, logger);
const fileDeps = (): Omit<FileRouteDeps, 'presign' | 'complete'> => ({
  principal: () => Promise.resolve(undefined),
  mobile: fieldMobileDeps(field, keyValue, logger),
  keyValue,
  options: () => ({}),
  env: field.env as NodeJS.ProcessEnv,
});

/** What a result says, in one word: its status, and its reason when it has one. */
const said = (r: SyncCommandResult | undefined): string =>
  r === undefined
    ? 'unanswered'
    : r.status === 'conflict'
      ? `conflict:${r.reason}`
      : r.status === 'rejected'
        ? `rejected:${r.error.reason ?? r.error.code}`
        : r.status;

/** The last answer each command got, by its idempotency key (a batch sent again answers anew). */
function lastAnswers(results: readonly SyncCommandResult[]): Map<string, SyncCommandResult> {
  const out = new Map<string, SyncCommandResult>();
  for (const r of results) out.set(r.idempotencyKey, r);
  return out;
}

const VOLUME_PROJECTS = 16;
const VOLUME_STEPS = 29;

describe('two phones five days offline, the office meanwhile, every command answered once (FLD-02)', () => {
  it('runs the script', async () => {
    // 1. The office, two engineers each with a phone, their projects, visits, a survey, a
    // checklist and a delivery on the road. Both phones sign in and pull.
    // The outbox keeps every earlier run's events, and this file's ids repeat: count from here.
    const [started] = await asMigrator((m) => m<{ at: string }[]>`select now()::text as at`);
    const since = started?.at ?? '';
    const e1Person = await fx.person('field_engineer', 'G4 sync engineer one');
    const e2Person = await fx.person('field_engineer', 'G4 sync engineer two');
    const e1 = new FieldPhone(
      await signInPhone(field, { ...e1Person, roleKey: 'field_engineer', entityIds: [E] }),
      syncDeps,
    );
    const e2 = new FieldPhone(
      await signInPhone(field, { ...e2Person, roleKey: 'field_engineer', entityIds: [E] }),
      syncDeps,
    );
    const E1 = e1.phone.userId;
    const E2 = e2.phone.userId;
    const shared: FieldJob = await fx.job({
      assignees: [E1, E2],
      steps: ['s_1', fx.qcStep, 's_3', 's_4'],
    });
    const held: FieldJob = await fx.job({ assignees: [E1], steps: ['h_1', 'h_2', 'h_3'] });
    const left: FieldJob = await fx.job({ assignees: [E2], steps: ['r_1', 'r_2'] });
    const volume: FieldJob[] = [];
    for (let i = 0; i < VOLUME_PROJECTS; i += 1) {
      volume.push(
        await fx.job({
          assignees: [E1],
          steps: Array.from({ length: VOLUME_STEPS }, (_, s) => `v_${String(s + 1)}`),
        }),
      );
    }
    const slot1 = await fx.visit(shared, 's_1', E1, 'confirmed', -1);
    const slot2 = await fx.visit(shared, 's_1', E2, 'confirmed', 3);
    const slotLeft = await fx.visit(left, 'r_1', E2, 'confirmed', -2);
    const surveyId = await fx.survey(shared, E1);
    const checklistId = await fx.checklist(1);
    const dispatchId = await fx.inTransit(shared);
    await e1.pull();
    await e2.pull();
    expect(e1.held.has(`projects:${shared.id}`)).toBe(true);
    expect(e1.held.has(`schedule_slots:${slot1}`)).toBe(true);
    expect(e2.held.has(`schedule_slots:${slot2}`)).toBe(true);

    // 2. Both phones work offline for the workshop's offline days; each command dated when the
    // person acted, spread over the days. Photos go up through presign and complete as they are
    // taken (the uploader's own queue; a photo never waits on a push).
    const offlineDays = WORKSHOP_DEFAULTS.field.offlineDays;
    const start = Date.now() - offlineDays * DAY + 60 * 60 * 1000;
    const at = (day: number, minute = 0) => new Date(start + day * DAY + minute * 60 * 1000);
    const upload = (
      purpose: 'survey_photo' | 'arrival_photo' | 'attendance_selfie' | 'expense_receipt',
    ) =>
      uploadFromPhone(e1.phone, fileDeps(), store, {
        entityId: E,
        purpose,
        capture: purpose === 'survey_photo' || purpose === 'arrival_photo',
      });
    const save = (phone: FieldPhone, answers: Record<string, unknown>, when: Date) =>
      phone.record(
        'projects.survey.save',
        surveyId,
        {
          entityId: E,
          projectId: shared.id,
          surveyId,
          answers,
          editedAt: Object.fromEntries(Object.keys(answers).map((k) => [k, when.toISOString()])),
        },
        when,
        shared.id,
      );
    const step = (phone: FieldPhone, job: FieldJob, key: string, when: Date) =>
      phone.record(
        'projects.milestone.complete',
        job.steps[key] ?? '',
        { entityId: E, projectId: job.id, milestoneKey: key },
        when,
        job.id,
      );

    // E1, the commands of every pushable collection on main but the site's (a Field Engineer
    // edits no site: crm.account.write is the office's).
    const named: Record<string, RecordedCommand> = {};
    named.visitDone = e1.record(
      'projects.slot.done',
      slot1,
      { entityId: E, slotId: slot1, note: 'Site seen' },
      at(0, 30),
      shared.id,
    );
    named.surveyStep = step(e1, shared, 's_1', at(0, 60));
    named.save1 = save(e1, { pumpType: 'submersible', staticLevelM: 30 }, at(0, 90));
    named.save2 = save(e1, { drawdownM: 4 }, at(0, 120));
    const photoIds = [newId(), newId()];
    for (const [i, photoId] of photoIds.entries()) {
      named[`photo${String(i + 1)}`] = e1.record(
        'projects.survey.photo.add',
        photoId,
        {
          entityId: E,
          projectId: shared.id,
          surveyId,
          photoId,
          fileId: await upload('survey_photo'),
          requirementCode: 'site_photos',
        },
        at(i, 150),
        shared.id,
      );
    }
    named.qc = e1.record(
      'projects.qc.submit',
      newId(),
      {
        entityId: E,
        projectId: shared.id,
        milestoneKey: fx.qcStep,
        checklistId,
        answers: [{ key: 'earthing', value: true }],
      },
      at(1, 30),
      shared.id,
    );
    named.arrival = e1.record(
      'inventory.dispatch.arrive',
      dispatchId,
      {
        entityId: E,
        projectId: shared.id,
        dispatchId,
        arrivalPhotoFileId: await upload('arrival_photo'),
      },
      at(1, 60),
      shared.id,
    );
    // E1's last edit of the survey: its delivery height is the field the office edits later.
    named.save3 = save(e1, { staticLevelM: 32, deliveryHeightM: 2 }, at(1, 90));
    named.held1 = step(e1, held, 'h_1', at(1, 120));
    named.held2 = step(e1, held, 'h_2', at(3, 120));
    const checkIns: RecordedCommand[] = [];
    for (let i = 0; i < 23; i += 1) {
      const id = newId();
      const when = at(Math.floor(i / 5), 300 + (i % 5) * 60);
      checkIns.push(
        e1.record(
          'hr.attendance.check_in',
          id,
          {
            id,
            entityId: E,
            type: i % 2 === 0 ? 'office_in' : 'office_out',
            at: when.toISOString(),
            geo: { lat: 26.6, lng: 75.6, accuracyM: 15 },
            selfieFileId: await upload('attendance_selfie'),
          },
          when,
        ),
      );
    }
    const claimId = newId();
    const lineId = newId();
    named.claim = e1.record(
      'finance.expense.claim.create',
      claimId,
      {
        id: claimId,
        entityId: E,
        lines: [
          {
            id: lineId,
            category: 'fuel',
            // The day in India, as the phone dates it.
            spentOn: istCalendarDate(at(2)),
            amount: '410.00',
            description: 'Diesel for the visit',
            receiptFileId: await upload('expense_receipt'),
            projectId: null,
          },
        ],
      },
      at(2, 600),
    );
    named.claimSubmit = e1.record(
      'finance.expense.claim.submit',
      claimId,
      { id: claimId, entityId: E },
      at(4, 600),
    );
    // The rest of E1's 500: the steps of the person's other jobs, in order, over the days.
    const volumeCommands: RecordedCommand[] = [];
    for (let s = 0; s < VOLUME_STEPS; s += 1) {
      for (const [p, job] of volume.entries()) {
        const minute = Math.floor(
          ((s * VOLUME_PROJECTS + p) / (VOLUME_STEPS * VOLUME_PROJECTS)) *
            (offlineDays - 0.2) *
            24 *
            60,
        );
        volumeCommands.push(
          step(e1, job, `v_${String(s + 1)}`, new Date(start + minute * 60 * 1000)),
        );
      }
    }
    expect(e1.outbox).toHaveLength(500);
    // The app's outbox sends in the order the person acted.
    e1.outbox.sort((a, b) => a.clientTime.localeCompare(b.clientTime));

    // E2: some of the same survey fields and others, the step E1 also completes, and the work
    // of the project the office takes them off.
    named.e2Save1 = save(e2, { staticLevelM: 29, pipeLengthM: 40 }, at(0, 10));
    named.e2Step = step(e2, shared, 's_1', at(0, 200));
    named.e2Left = step(e2, left, 'r_1', at(1, 10));
    named.e2LeftVisit = e2.record(
      'projects.slot.done',
      slotLeft,
      { entityId: E, slotId: slotLeft, note: 'Site seen' },
      at(1, 20),
      left.id,
    );
    named.e2Save2 = save(e2, { drawdownM: 5 }, at(4, 10));

    // 3. Meanwhile the office: the job on hold on day 3, a survey field edited after E1's edit,
    // and E2 taken off a project.
    const office = { entityIds: [E] };
    await executeCommand(fx.office, office, holdProject, {
      entityId: E,
      projectId: held.id,
      reason: 'The customer asked to wait',
    });
    await executeCommand(fx.office, office, saveSurvey, {
      entityId: E,
      projectId: shared.id,
      surveyId,
      answers: { deliveryHeightM: 3 },
      editedAt: { deliveryHeightM: new Date().toISOString() },
    });
    // Taking a person off a project is two steps on main: their visit there cancelled (J5), and
    // the assignment ended (J1); a visit left in place stays its engineer's (the report's note).
    await executeCommand(fx.office, office, cancelSlot, {
      entityId: E,
      slotId: slotLeft,
      reason: 'Another engineer takes this job',
      seen: await visitShown(slotLeft),
    });
    await fx.unassign(left, E2);

    // 4. E1 reconnects and pushes in order; the third batch's answer is lost and the batch sent
    // again. Then E2 pushes.
    const round1 = await e1.push({ loseAnswerOf: [3] });
    expect(round1.batches.map((b) => b.sent)).toEqual([100, 100, 100, 100, 100, 100]);
    expect(round1.batches.every((b) => b.status === 200)).toBe(true);
    const round2 = await e2.push();

    // 5. Each command answered once, with the answer its case calls for.
    const answers = lastAnswers([...round1.results, ...round2.results]);
    expect(answers.size).toBe(505);
    // Applied now, or replayed from the batch's first sending: either way it ran once.
    const of = (c: RecordedCommand | undefined) => {
      const answer = said(c === undefined ? undefined : answers.get(c.idempotencyKey));
      return answer === 'applied' || answer === 'replayed' ? 'ran' : answer;
    };
    // The third batch was sent twice: the second answer is the one kept, and nothing in it ran
    // again (each command applied the first time is replayed).
    const third = round1.results.slice(200, 300);
    expect(third.filter((r) => r.status === 'applied')).toEqual([]);
    expect(third.filter((r) => r.status === 'replayed').length).toBeGreaterThan(90);
    expect({
      visitDone: of(named.visitDone),
      surveyStep: of(named.surveyStep),
      save1: of(named.save1),
      save2: of(named.save2),
      photo1: of(named.photo1),
      photo2: of(named.photo2),
      qc: of(named.qc),
      arrival: of(named.arrival),
      save3: of(named.save3),
      held1: of(named.held1),
      held2: of(named.held2),
      claim: of(named.claim),
      claimSubmit: of(named.claimSubmit),
      e2Save1: of(named.e2Save1),
      e2Step: of(named.e2Step),
      e2Left: of(named.e2Left),
      e2LeftVisit: of(named.e2LeftVisit),
      e2Save2: of(named.e2Save2),
    }).toEqual({
      visitDone: 'ran',
      surveyStep: 'ran',
      save1: 'ran',
      save2: 'ran',
      photo1: 'ran',
      photo2: 'ran',
      qc: 'ran',
      arrival: 'ran',
      // Only the office's later field is the server's; the rest of the edit applied.
      save3: 'conflict:field_newer_on_server',
      // The job went on hold: a refused transition, with the server's record.
      held1: 'conflict:state_changed',
      held2: 'conflict:state_changed',
      claim: 'ran',
      claimSubmit: 'ran',
      // E1's later edit of the static level stands; E2's pipe length applied.
      e2Save1: 'conflict:field_newer_on_server',
      e2Step: 'conflict:state_changed',
      e2Left: 'conflict:record_removed',
      // The visit was cancelled as the person was taken off: a change of state, with no record,
      // since the phone holds no cancelled visit (the report's note).
      e2LeftVisit: 'conflict:state_changed',
      // A later command of a record whose earlier one conflicted waits for the person's choice.
      e2Save2: 'held',
    });
    const save3 = answers.get(named.save3.idempotencyKey);
    expect(save3).toMatchObject({ fields: ['deliveryHeightM'] });
    const e2Save1 = answers.get(named.e2Save1.idempotencyKey);
    expect(e2Save1).toMatchObject({ fields: ['staticLevelM'] });
    const held1 = answers.get(named.held1.idempotencyKey);
    expect(held1).toMatchObject({ server: { state: 'open', key: 'h_1' } });
    expect(answers.get(named.e2Left.idempotencyKey)).toMatchObject({ server: null });
    expect(answers.get(named.e2LeftVisit.idempotencyKey)).toMatchObject({ server: null });
    for (const c of [...checkIns, ...volumeCommands]) {
      expect({ name: c.name, answer: of(c) }).toEqual({
        name: c.name,
        answer: 'ran',
      });
    }

    // 6. Nothing doubled, nothing lost: one row and one event per applied command.
    const volumeIds = volume.map((j) => j.id);
    const [counts] = await asMigrator(
      (m) => m<
        {
          steps: number;
          checkIns: number;
          claims: number;
          lines: number;
          photos: number;
          inspections: number;
          slotDone: number;
        }[]
      >`
        select
          (select count(*)::int from project_milestones where project_id = any (${volumeIds}) and state = 'done') as steps,
          (select count(*)::int from attendance_events where id = any (${checkIns.map((c) => c.id)})) as "checkIns",
          (select count(*)::int from expense_claims where id = ${claimId} and state = 'submitted') as claims,
          (select count(*)::int from expense_lines where claim_id = ${claimId}) as lines,
          (select count(*)::int from survey_photos where survey_id = ${surveyId}) as photos,
          (select count(*)::int from qc_inspections where project_id = ${shared.id}) as inspections,
          (select count(*)::int from schedule_slots where id = ${slot1} and state = 'done') as "slotDone"`,
    );
    expect(counts).toEqual({
      steps: VOLUME_PROJECTS * VOLUME_STEPS,
      checkIns: 23,
      claims: 1,
      lines: 1,
      photos: 2,
      inspections: 1,
      slotDone: 1,
    });
    const [events] = await asOutboxPublisher(
      (o) => o<{ steps: number; delivered: number; sharedSteps: number }[]>`
        select
          (select count(*)::int from outbox_events
            where aggregate_id = any (${volumeIds}) and type = 'projects.project.milestone_completed'
              and created_at >= ${since}::timestamptz) as steps,
          (select count(*)::int from outbox_events
            where aggregate_id = ${dispatchId} and type = 'inventory.dispatch.delivered') as delivered,
          (select count(*)::int from outbox_events
            where aggregate_id = ${shared.id} and type = 'projects.project.milestone_completed'
              and created_at >= ${since}::timestamptz) as "sharedSteps"`,
    );
    expect(events).toEqual({ steps: VOLUME_PROJECTS * VOLUME_STEPS, delivered: 1, sharedSteps: 1 });
    const [left2] = await asMigrator(
      (m) => m<{ open: number; slot: string }[]>`
        select (select count(*)::int from project_milestones where project_id = ${left.id} and state = 'open') as open,
               (select state from schedule_slots where id = ${slotLeft}) as slot`,
    );
    expect(left2).toEqual({ open: 2, slot: 'cancelled' });
    // The survey holds each field's newest edit, and the office's field.
    const [survey] = await asMigrator(
      (m) => m<{ answers: Record<string, unknown> }[]>`
        select answers_json as answers from surveys where id = ${surveyId}`,
    );
    expect(survey?.answers).toMatchObject({
      pumpType: 'submersible',
      staticLevelM: 32,
      drawdownM: 4,
      deliveryHeightM: 3,
      pipeLengthM: 40,
    });

    // 7. The office resumes the job; E1 chooses Send mine again for the held steps, and E2 sends
    // its held edit; each applies once. Both phones then pull and hold exactly the server's
    // records, as a phone pulling everything afresh holds them.
    await executeCommand(fx.office, office, resumeProject, { entityId: E, projectId: held.id });
    const again = [step(e1, held, 'h_1', new Date()), step(e1, held, 'h_2', new Date())];
    const resent1 = await e1.push();
    expect(resent1.results.map(said)).toEqual(['applied', 'applied']);
    // The held edit goes again as it was recorded, with its own key: it never ran. E1's edit of
    // the same field reached the server first, after E2 made theirs offline: on main a field is
    // stamped when its edit reaches the server, so E2 is shown the server's value (the report's
    // note), and chooses Send mine again, which dates the edit now; it applies once.
    e2.outbox.push(named.e2Save2);
    const resent2 = await e2.push();
    expect(resent2.results.map(said)).toEqual(['conflict:field_newer_on_server']);
    expect(resent2.results[0]).toMatchObject({ fields: ['drawdownM'] });
    save(e2, { drawdownM: 5 }, new Date());
    const mine = await e2.push();
    expect(mine.results.map(said)).toEqual(['applied']);
    const sentAgain = await e1.pushBatch(again, crypto.randomUUID());
    expect(sentAgain.status).toBe(200);
    expect((sentAgain.body as { results: SyncCommandResult[] }).results.map(said)).toEqual([
      'replayed',
      'replayed',
    ]);
    const [heldSteps] = await asMigrator(
      (m) => m<{ done: number }[]>`
        select count(*)::int as done from project_milestones
         where project_id = ${held.id} and state = 'done'`,
    );
    expect(heldSteps?.done).toBe(2);
    const [after] = await asMigrator(
      (m) => m<{ answers: Record<string, unknown> }[]>`
        select answers_json as answers from surveys where id = ${surveyId}`,
    );
    expect(after?.answers).toMatchObject({ drawdownM: 5, deliveryHeightM: 3, staticLevelM: 32 });

    for (const phone of [e1, e2]) {
      await phone.pull();
      // E2 was taken off a project: its working set changed shape, so its cursor is answered as
      // expired and it loads everything again; E1's carries on.
      expect({ phone: phone === e1 ? 'E1' : 'E2', reloads: phone.reloads }).toEqual({
        phone: phone === e1 ? 'E1' : 'E2',
        reloads: phone === e1 ? 0 : 1,
      });
      const fresh = new FieldPhone(phone.phone, syncDeps);
      await fresh.pull();
      expect([...phone.held.keys()].sort()).toEqual([...fresh.held.keys()].sort());
      for (const [key, record] of fresh.held)
        expect({ key, record: phone.held.get(key) }).toEqual({ key, record });
    }
  }, 600_000);
});
