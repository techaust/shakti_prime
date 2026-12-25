import logger from '@nozbe/watermelondb/utils/common/logger';
import { describeConflict } from '../sync/describe';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { withUploads } from '../test/with-uploads';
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
    list: () => [],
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
  const transport = office.transport(by);
  // F5: the uploader sends the photos beside the engine (`test/with-uploads.ts`).
  return withUploads(
    createSyncEngine(memoryDatabase(`offline-day-${String(n)}`), transport, {
      owner: PERSON,
      now: office.now,
      ...(files === undefined ? {} : { files }),
    }),
    transport.photos,
    { now: office.now, ...(files === undefined ? {} : { files }) },
  );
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
      photoId: await keepFieldPhoto(engine, {
        purpose: 'arrival_photo',
        entityId: 2,
        photo: photo('arrival'),
        position: undefined,
        at: at(),
      }),
    });
    await recordSignature(engine, files, {
      entityId: 2,
      projectId: j.projectId,
      signatureId: engine.newRecordId(),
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
    // The signature with its signer's name stays on the phone only until it is sent.
    const signatures = engine.database.get(SYNC_TABLES.signatures);
    expect(await signatures.query().fetchCount()).toBe(1);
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
    // Each command was applied while its photo's checks were still running, as the office's rule
    // takes it (a file whose upload completed and that its checks have not refused).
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

    // Nothing waits, the signature's row has left the phone, and another sync sends nothing again.
    const pushes = office.pushes.length;
    expect(await engine.waitingCommands()).toEqual([]);
    expect(await signatures.query().fetchCount()).toBe(0);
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
      field: 'staticLevelM',
      label: 'conflicts.fields.staticLevelM',
      mine: { text: '29' },
      office: { text: '32' },
      // The person's to choose, with when each was typed and who the other is.
      asked: true,
      mineAt: '2026-11-28T06:00:30.000Z',
      officeAt: '2026-11-28T06:02:00.000Z',
      officeBy: 'Sunita Devi',
    });
  });
});

/** A pump survey answered in full on the phone, offline, with two photos, then submitted. */
async function surveyOffline(engine: SyncEngine, office: FakeOffice, j: Job): Promise<string> {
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
      at: new Date(office.now()).toISOString(),
      sitePhoto,
    });
  }
  await submitSurvey(engine, { entityId: 2, projectId: j.projectId, surveyId });
  return surveyId;
}

/** A command waiting for the person, as the Conflicts screen describes it. */
async function firstToCheck(engine: SyncEngine) {
  const [item] = await engine.toCheck();
  if (item === undefined) throw new Error('nothing to check');
  return {
    item,
    view: describeConflict({
      name: item.name,
      status: item.status,
      reason: item.reason,
      input: item.input,
      server: item.server,
      kept: item.kept,
    }),
  };
}

describe('a survey whose photo cannot be uploaded at first', () => {
  it('sends the submit only after every photo has joined the survey', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    office.setOnline(false);
    await surveyOffline(engine, office, j);
    office.setOnline(true);
    // The first photo's upload address is refused once (a server error); the second goes, and
    // F5's uploader tries the first again at its next run (Send now here).
    office.failNextPresign();
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(office.effects.map((e) => e.name)).toEqual([
      'projects.survey.save',
      'projects.survey.photo.add',
    ]);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(office.effects.map((e) => e.name)).toEqual([
      'projects.survey.save',
      'projects.survey.photo.add',
      'projects.survey.photo.add',
      'projects.survey.submit',
    ]);
    // Never in the same push as a photo of it, so the office never holds one behind the other.
    const submitted = office.pushes.find((batch) =>
      batch.some((c) => c.name === 'projects.survey.submit'),
    );
    expect(submitted?.map((c) => c.name)).toEqual(['projects.survey.submit']);
    const photos = [...office.records.values()].filter((r) => r.collection === 'survey_photos');
    expect(photos).toHaveLength(2);
  });

  it('keeps the submit waiting while a photo of it waits for the person', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    office.setOnline(false);
    await surveyOffline(engine, office, j);
    const [first] = await engine
      .waitingCommands()
      .then((rows) => rows.filter((r) => r.name === 'projects.survey.photo.add'));
    // The phone lost the first photo (its folder emptied) before it was sent.
    const kept = await engine.database
      .get(SYNC_TABLES.photos)
      .find(String(first?.photos[0]))
      .then((p) => String(p._getRaw('uri')));
    office.loseOnPhone(kept);
    office.setOnline(true);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 1 });
    expect(office.effects.map((e) => e.name)).toEqual([
      'projects.survey.save',
      'projects.survey.photo.add',
    ]);
    expect((await firstToCheck(engine)).view.why).toBe('conflicts.refused.photo_missing');
    // The person has seen it and lets it go: the submit goes with the next sync.
    const { item } = await firstToCheck(engine);
    await engine.resolve(item.id, 'theirs');
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(office.effects.at(-1)?.name).toBe('projects.survey.submit');
  });
});

describe('a photo the office’s checks refused', () => {
  it('refuses the command naming it, and shows why to check', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    office.setOnline(false);
    await recordArrival(engine, {
      entityId: 2,
      projectId: j.projectId,
      dispatchId: j.dispatchId,
      photoId: await keepFieldPhoto(engine, {
        purpose: 'arrival_photo',
        entityId: 2,
        photo: photo('arrival'),
        position: HERE,
        at: new Date(office.now()).toISOString(),
      }),
    });
    office.setOnline(true);
    // The upload completes at the office, but its answer is lost; the checks then refuse the file.
    office.loseNextComplete();
    expect(await engine.syncOnce()).toEqual({ kind: 'offline' });
    const [upload] = [...office.uploads.values()];
    office.checkFile(String(upload?.fileId), 'rejected');
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 1 });
    expect(office.effects).toEqual([]);
    const { view } = await firstToCheck(engine);
    expect(view).toMatchObject({
      title: 'conflicts.commands.arrive',
      why: 'conflicts.refused.arrival_photo_missing',
    });
  });

  it('takes a photo whose checks passed, as one still being checked', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    office.setOnline(false);
    await recordArrival(engine, {
      entityId: 2,
      projectId: j.projectId,
      dispatchId: j.dispatchId,
      photoId: await keepFieldPhoto(engine, {
        purpose: 'arrival_photo',
        entityId: 2,
        photo: photo('arrival'),
        position: HERE,
        at: new Date(office.now()).toISOString(),
      }),
    });
    office.setOnline(true);
    office.loseNextComplete();
    expect(await engine.syncOnce()).toEqual({ kind: 'offline' });
    const [upload] = [...office.uploads.values()];
    office.checkFile(String(upload?.fileId), 'ready');
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(office.effects.map((e) => e.name)).toEqual(['inventory.dispatch.arrive']);
  });
});

describe('a checklist the office replaced', () => {
  it('is refused with its own reason, which the person reads in plain words', async () => {
    const office = fakeOffice();
    const j = job(office);
    const engine = phone(office);
    await engine.syncOnce();
    office.setOnline(false);
    await submitChecklist(engine, {
      entityId: 2,
      projectId: j.projectId,
      milestoneId: j.installStep,
      milestoneKey: 'install',
      checklistId: j.checklistId,
      answers: [{ key: 'earthing', value: true }],
    });
    // The office publishes a newer version of the step's checklist before the phone has signal.
    const newer = [...office.records.values()].find((r) => r.collection === 'checklists');
    if (newer === undefined) throw new Error('no checklist');
    office.put('checklists', newer.id, { ...newer.record, checklistId: officeId(), version: 2 });
    office.setOnline(true);
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 1 });
    const { view } = await firstToCheck(engine);
    expect(view).toMatchObject({
      title: 'conflicts.commands.submitChecklist',
      why: 'conflicts.refused.qc_checklist_changed',
    });
  });
});

describe('a signature the office refused', () => {
  it('leaves the phone with its command once the person has seen it', async () => {
    const office = fakeOffice();
    const j = job(office);
    const files = memoryFiles();
    const engine = phone(office, files);
    await engine.syncOnce();
    office.setOnline(false);
    await recordSignature(engine, files, {
      entityId: 2,
      projectId: j.projectId,
      signatureId: engine.newRecordId(),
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
      at: new Date(office.now()).toISOString(),
    });
    office.setOnline(true);
    office.loseNextComplete();
    expect(await engine.syncOnce()).toEqual({ kind: 'offline' });
    const [upload] = [...office.uploads.values()];
    office.checkFile(String(upload?.fileId), 'rejected');
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 1 });
    const signatures = engine.database.get(SYNC_TABLES.signatures);
    // Still on the phone while the person has not seen the refusal.
    expect(await signatures.query().fetchCount()).toBe(1);
    const { item, view } = await firstToCheck(engine);
    expect(view.why).toBe('conflicts.refused.signature_file');
    await engine.resolve(item.id, 'theirs');
    expect(await signatures.query().fetchCount()).toBe(0);
  });
});
