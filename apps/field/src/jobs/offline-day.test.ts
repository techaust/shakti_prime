import logger from '@nozbe/watermelondb/utils/common/logger';
import { describeConflict } from '../sync/describe';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import {
  checklistRecord,
  companyRecord,
  fakeOffice,
  materialRecord,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  slotRecord,
  stepRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import {
  addSurveyPhoto,
  keepFieldPhoto,
  markVisitDone,
  recordArrival,
  recordSignature,
  saveSurveyAnswers,
  submitChecklist,
  submitSurvey,
} from './job-actions';
import { localSurvey, NO_RECORDS, todaysVisits, type JobRecords } from './job-records';
import type { PhotoFiles } from './photo-files';

// F3 on the phone (docs/03-roadmap-appendix/phase4.md §8.4 and §13, PRD FLD-01): an engineer's
// day with no signal, then back online. Each task is kept on the phone with its photos and their
// place and time, reaches the office once and in order after its photos, with an answer lost on the
// way, and nothing is sent again. The office's side is played in memory under the same contracts
// (`test/fake-office.ts`); the server's own behaviour is proved on Postgres in
// `apps/web/tests/field-jobs.test.ts`.

logger.silence();
let n = 0;
const HERE = { lat: 26.5012, lng: 74.8503, accuracyM: 9 };
const photo = (name: string) => ({
  uri: `file:///cache/${name}.jpg`,
  contentType: 'image/jpeg',
  size: 150_000,
  sha256: 'e'.repeat(64),
});

/** A stand-in for the documents folder: what was kept, written and deleted. */
function memoryFiles(): PhotoFiles & { kept: string[]; dropped: string[]; written: number } {
  const files = {
    kept: [] as string[],
    dropped: [] as string[],
    written: 0,
    keep(uri: string, name: string) {
      files.kept.push(uri);
      return Promise.resolve(`file:///documents/photos/${name}`);
    },
    write(_bytes: Uint8Array, name: string) {
      files.written += 1;
      return Promise.resolve(`file:///documents/photos/${name}`);
    },
    drop(uri: string) {
      files.dropped.push(uri);
    },
  };
  return files;
}

interface Job {
  projectId: string;
  surveyStep: string;
  installStep: string;
  handoverStep: string;
  slotId: string;
  dispatchId: string;
  checklistId: string;
}

/** A job with a visit today, a checklist on its install step and a delivery on the way. */
function job(office: FakeOffice): Job {
  const siteId = officeId();
  const projectId = officeId();
  const [surveyStep, installStep, handoverStep] = [officeId(), officeId(), officeId()];
  const slotId = officeId();
  const dispatchId = officeId();
  const checklistId = officeId();
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', surveyStep, stepRecord(projectId, 1, 'survey'));
  office.put('project_milestones', installStep, stepRecord(projectId, 2, 'install'));
  office.put('project_milestones', handoverStep, stepRecord(projectId, 3, 'handover'));
  office.put(
    'schedule_slots',
    slotId,
    slotRecord(projectId, surveyStep, new Date(office.now() - 30 * 60_000).toISOString()),
  );
  office.put('checklists', officeId(), checklistRecord(checklistId, 'install'));
  office.put('material_issues', dispatchId, materialRecord(projectId));
  return { projectId, surveyStep, installStep, handoverStep, slotId, dispatchId, checklistId };
}

function phone(office: FakeOffice, files?: PhotoFiles, by = PERSON): SyncEngine {
  n += 1;
  return createSyncEngine(memoryDatabase(`offline-day-${String(n)}`), office.transport(by), {
    now: office.now,
    ...(files === undefined ? {} : { files }),
  });
}

/** What the screens read, straight from the store. */
async function records(engine: SyncEngine): Promise<JobRecords> {
  const db = engine.database;
  const rows = async (table: string) =>
    (await db.get(table).query().fetch()).map((r) => ({
      ...(JSON.parse(String(r._getRaw('record'))) as Record<string, unknown>),
      id: r.id,
    }));
  const waiting = await engine.waitingCommands();
  return {
    ...NO_RECORDS,
    projects: (await rows(SYNC_TABLES.projects)) as unknown as JobRecords['projects'],
    milestones: (await rows(SYNC_TABLES.projectMilestones)) as unknown as JobRecords['milestones'],
    slots: (await rows(SYNC_TABLES.scheduleSlots)) as unknown as JobRecords['slots'],
    surveys: (await rows(SYNC_TABLES.surveys)) as unknown as JobRecords['surveys'],
    surveyPhotos: (await rows(SYNC_TABLES.surveyPhotos)) as unknown as JobRecords['surveyPhotos'],
    waiting: waiting.map((w) => ({
      recordId: w.recordId,
      name: w.name,
      input: w.input,
      photos: w.photos,
    })),
  };
}

const ANSWERS = {
  pumpType: 'submersible',
  drive: 'solar',
  pipeMaterial: 'hdpe',
  staticLevelM: 30,
  drawdownM: 5,
  deliveryHeightM: 2,
  pipeLengthM: 40,
  pipeInnerDiameterMm: 50,
  flowLph: 5000,
  remarks: 'Borewell beside the gate',
};

describe("an engineer's day with no signal (FLD-01)", () => {
  it('keeps every task on the phone, then sends each once, in order, after its photos', async () => {
    const office = fakeOffice();
    const j = job(office);
    const files = memoryFiles();
    const engine = phone(office, files);
    await engine.syncOnce();
    const at = () => new Date(office.now()).toISOString();

    // The day, offline.
    office.setOnline(false);
    const before = await records(engine);
    expect(todaysVisits(before, new Date(office.now()))).toEqual([
      expect.objectContaining({
        done: false,
        project: expect.objectContaining({ id: j.projectId }),
      }),
    ]);
    const surveyId = engine.newRecordId();
    await saveSurveyAnswers(engine, {
      entityId: 2,
      projectId: j.projectId,
      surveyId,
      answers: ANSWERS,
      edited: Object.keys(ANSWERS),
    });
    for (const [i, sitePhoto] of [true, false].entries()) {
      await addSurveyPhoto(engine, {
        entityId: 2,
        projectId: j.projectId,
        surveyId,
        photo: photo(`survey-${String(i)}`),
        position: HERE,
        at: at(),
        sitePhoto,
      });
    }
    await submitSurvey(engine, { entityId: 2, projectId: j.projectId, surveyId });
    const qcPhoto = await keepFieldPhoto(engine, {
      purpose: 'qc_photo',
      entityId: 2,
      photo: photo('panel'),
      position: HERE,
      at: at(),
    });
    await submitChecklist(engine, {
      entityId: 2,
      projectId: j.projectId,
      milestoneId: j.installStep,
      milestoneKey: 'install',
      checklistId: j.checklistId,
      answers: [
        { key: 'earthing', value: true },
        { key: 'panel_photo', value: [qcPhoto] },
      ],
    });
    // The arrival's photo is taken with location off: kept with its time and no position.
    await recordArrival(engine, {
      entityId: 2,
      projectId: j.projectId,
      dispatchId: j.dispatchId,
      photo: photo('arrival'),
      position: undefined,
      at: at(),
    });
    await recordSignature(engine, files, {
      entityId: 2,
      projectId: j.projectId,
      handoverStepId: j.handoverStep,
      strokes: [
        [
          { x: 10, y: 10 },
          { x: 90, y: 40 },
        ],
      ],
      pad: { width: 100, height: 50 },
      signerName: 'Bhanwar Lal',
      position: HERE,
      at: at(),
      owner: '',
    });
    await markVisitDone(engine, { entityId: 2, slotId: j.slotId });

    // What the phone shows meanwhile: the survey as filled, submitted and waiting, the visit done.
    const offline = await records(engine);
    const survey = localSurvey(offline, j.projectId);
    expect(survey).toMatchObject({ id: surveyId, submitWaiting: true });
    expect(survey.answers).toEqual(ANSWERS);
    expect(survey.photos.map((p) => [p.sitePhoto, p.waiting])).toEqual([
      [true, true],
      [false, true],
    ]);
    expect(todaysVisits(offline, new Date(office.now()))[0]?.done).toBe(true);
    expect(await engine.syncOnce()).toEqual({ kind: 'offline' });
    expect(office.effects).toEqual([]);
    // Every photo was copied out of the camera's cache; the signature written there.
    expect(files.kept).toHaveLength(4);
    expect(files.written).toBe(1);

    // Back online; the first answer is lost on the way, so the phone sends again.
    office.setOnline(true);
    office.loseNextAnswer();
    await engine.syncOnce();
    const done = await engine.syncOnce();
    expect(done).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(office.effects.map((e) => e.name)).toEqual([
      'projects.survey.save',
      'projects.survey.photo.add',
      'projects.survey.photo.add',
      'projects.survey.submit',
      'projects.qc.submit',
      'inventory.dispatch.arrive',
      'projects.handover.sign',
      'projects.slot.done',
    ]);
    expect(new Set(office.effects.map((e) => e.key)).size).toBe(office.effects.length);

    // Each photo reached the office before the command naming it, with its place and time.
    const uploads = [...office.uploads.values()];
    expect(uploads.map((u) => u.photo.purpose).sort()).toEqual([
      'arrival_photo',
      'qc_photo',
      'signature',
      'survey_photo',
      'survey_photo',
    ]);
    for (const u of uploads) expect(u.status).toBe('scanning');
    const arrival = uploads.find((u) => u.photo.purpose === 'arrival_photo');
    expect(arrival?.photo.capture).toEqual({
      at: expect.any(String),
      lat: null,
      lng: null,
      accuracyM: null,
    });
    const survey0 = uploads.find((u) => u.photo.purpose === 'survey_photo');
    expect(survey0?.photo.capture).toMatchObject({ lat: HERE.lat, lng: HERE.lng, accuracyM: 9 });
    // The photo inside the checklist's answer is the office's file, not the phone's.
    const qcSent = office.pushes.flat().find((c) => c.name === 'projects.qc.submit');
    const qcFile = uploads.find((u) => u.photo.purpose === 'qc_photo')?.fileId;
    expect(qcSent?.input.answers).toEqual([
      { key: 'earthing', value: true },
      { key: 'panel_photo', value: [qcFile] },
    ]);
    // Each copy in the documents folder is deleted once the office has the photo.
    expect(files.dropped).toHaveLength(5);

    // Nothing waits, and another sync sends nothing again.
    const pushes = office.pushes.length;
    expect(await engine.waitingCommands()).toEqual([]);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', sent: 0 });
    expect(office.pushes).toHaveLength(pushes);
    const after = await records(engine);
    expect(localSurvey(after, j.projectId)).toMatchObject({
      state: 'submitted',
      submitWaiting: false,
    });
  });
});

describe('two phones editing one survey', () => {
  it('merges their answers field by field, and shows an office change made later to check', async () => {
    const office = fakeOffice();
    const j = job(office);
    const helper = officeId();
    const a = phone(office);
    const b = phone(office, undefined, helper);
    await a.syncOnce();
    await b.syncOnce();
    office.setOnline(false);
    // Both start the job's survey offline, each under its own id.
    await saveSurveyAnswers(a, {
      entityId: 2,
      projectId: j.projectId,
      surveyId: a.newRecordId(),
      answers: { pumpType: 'submersible', staticLevelM: 30 },
      edited: ['pumpType', 'staticLevelM'],
    });
    office.advance(60_000);
    await saveSurveyAnswers(b, {
      entityId: 2,
      projectId: j.projectId,
      surveyId: b.newRecordId(),
      answers: { drawdownM: 4 },
      edited: ['drawdownM'],
    });
    office.setOnline(true);
    await b.syncOnce();
    // The office corrects the static level after phone A's edit, before A has signal.
    office.advance(60_000);
    office.setOnline(true);
    await a.syncOnce();
    office.editSurvey(j.projectId, { staticLevelM: 32 });
    office.setOnline(false);
    await saveSurveyAnswers(a, {
      entityId: 2,
      projectId: j.projectId,
      surveyId: String(localSurvey(await records(a), j.projectId).id),
      answers: { staticLevelM: 29, flowLph: 4000 },
      edited: ['staticLevelM', 'flowLph'],
    });
    // A's edit is dated before the office's: A changed it offline earlier than the office did.
    const waiting = await a.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
    await a.database.write(async () => {
      for (const row of waiting) {
        await row.update((r) => {
          const input = r.input;
          const editedAt = input.editedAt as Record<string, string>;
          r._setRaw(
            'input',
            JSON.stringify({
              ...input,
              editedAt: Object.fromEntries(
                Object.keys(editedAt).map((f) => [
                  f,
                  new Date(office.now() - 90_000).toISOString(),
                ]),
              ),
            }),
          );
        });
      }
    });
    office.setOnline(true);
    expect(await a.syncOnce()).toMatchObject({ kind: 'done', toCheck: 1 });
    const surveyRecord = [...office.records.values()].find((r) => r.collection === 'surveys');
    expect(surveyRecord?.record.answers).toEqual({
      pumpType: 'submersible',
      staticLevelM: 32,
      drawdownM: 4,
      flowLph: 4000,
    });
    const [conflict] = await a.toCheck();
    const view = describeConflict({
      name: conflict?.name ?? '',
      status: conflict?.status ?? 'pending',
      reason: conflict?.reason ?? null,
      input: conflict?.input ?? {},
      server: conflict?.server ?? null,
      kept: conflict?.kept ?? [],
    });
    expect(view).toMatchObject({
      title: 'conflicts.commands.saveSurvey',
      why: 'conflicts.reasons.field_newer_on_server',
      canSendAgain: true,
    });
    expect(view.rows[0]).toEqual({
      label: 'conflicts.fields.staticLevelM',
      mine: { text: '29' },
      office: { text: '32' },
    });
  });
});
