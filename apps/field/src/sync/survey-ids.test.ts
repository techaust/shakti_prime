import logger from '@nozbe/watermelondb/utils/common/logger';
import { addSurveyPhoto, saveSurveyAnswers, submitSurvey } from '../jobs/job-actions';
import { ENTITY, fakeOffice, officeId, PERSON, projectRecord } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { withUploads } from '../test/with-uploads';
import { createSyncEngine } from './engine';
import type { OutboxModel } from './models';
import { SYNC_TABLES } from './schema';

// Work kept by an earlier version of the app, which gave two jobs' surveys one id: the office
// refuses the second "for now" for ever (`concurrent_change`), so it must leave under its own.

logger.silence();
let n = 0;

const ANSWERS = {
  pumpType: 'submersible',
  drive: 'solar',
  pipeMaterial: 'hdpe',
  staticLevelM: 30,
  drawdownM: 6,
  deliveryHeightM: 2,
  pipeLengthM: 40,
  pipeInnerDiameterMm: 63,
  flowLph: 12_000,
};

function twoJobs() {
  const office = fakeOffice();
  const [a, b] = [officeId(), officeId()];
  office.put('projects', a, projectRecord(officeId()));
  office.put('projects', b, { ...projectRecord(officeId()), projectNo: 'SS/PRJ/2026-27/0002' });
  n += 1;
  const transport = office.transport(PERSON);
  const engine = withUploads(
    createSyncEngine(memoryDatabase(`survey-ids-${String(n)}`), transport, {
      owner: PERSON,
      now: office.now,
    }),
    transport.photos,
    { now: office.now },
  );
  const save = (projectId: string, surveyId: string, answers: Record<string, unknown>) =>
    saveSurveyAnswers(engine, {
      entityId: ENTITY,
      projectId,
      surveyId,
      answers,
      edited: Object.keys(answers),
    });
  const surveys = async () =>
    (await engine.database.get(SYNC_TABLES.surveys).query().fetch()).map((r) => ({
      id: r.id,
      ...(JSON.parse(String(r._getRaw('record'))) as {
        projectId: string;
        state: string;
        answers: Record<string, unknown>;
      }),
    }));
  const waiting = () => engine.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetchCount();
  return { office, engine, a, b, save, surveys, waiting };
}

describe("two jobs' surveys kept under one id by an earlier version", () => {
  it('both reach the office, each whole and under its own id', async () => {
    const { engine, a, b, save, surveys, waiting } = twoJobs();
    const shared = engine.newRecordId();
    await save(a, shared, { staticLevelM: 120 });
    await save(b, shared, ANSWERS);
    await addSurveyPhoto(engine, {
      entityId: ENTITY,
      projectId: b,
      surveyId: shared,
      photo: { uri: 'file:///b.jpg', contentType: 'image/jpeg', size: 9, sha256: 'b'.repeat(64) },
      position: undefined,
      at: '2026-11-28T04:30:00.000Z',
      sitePhoto: true,
    });
    await submitSurvey(engine, { entityId: ENTITY, projectId: b, surveyId: shared });
    await save(a, shared, { drawdownM: 8 });
    expect(await engine.syncOnce()).toMatchObject({ kind: 'done', toCheck: 0 });
    expect(await waiting()).toBe(0);
    const kept = await surveys();
    expect(kept).toHaveLength(2);
    expect(kept.find((s) => s.projectId === a)).toMatchObject({
      id: shared,
      state: 'open',
      answers: { staticLevelM: 120, drawdownM: 8 },
    });
    const second = kept.find((s) => s.projectId === b);
    expect(second).toMatchObject({ state: 'submitted', answers: ANSWERS });
    expect(second?.id === shared).toBe(false);
  });

  it('leaves the phone though the job the office has under the id left the person’s work', async () => {
    const { office, engine, a, b, save, surveys, waiting } = twoJobs();
    const shared = engine.newRecordId();
    await save(a, shared, { staticLevelM: 120 });
    await engine.syncOnce();
    // Job A goes to someone else: nothing on the phone names it any more, and the id is taken.
    office.remove(a);
    office.remove(shared);
    await engine.syncOnce();
    expect(await surveys()).toEqual([]);
    office.takeSurveyId(shared);
    await save(b, shared, { staticLevelM: 30 });
    await addSurveyPhoto(engine, {
      entityId: ENTITY,
      projectId: b,
      surveyId: shared,
      photo: { uri: 'file:///b.jpg', contentType: 'image/jpeg', size: 9, sha256: 'b'.repeat(64) },
      position: undefined,
      at: '2026-11-28T04:30:00.000Z',
      sitePhoto: true,
    });
    // Refused for now the first time; the next sync gives it an id of its own, and all of it goes.
    await engine.syncOnce();
    expect(await waiting()).toBe(2);
    await engine.syncOnce();
    expect(await waiting()).toBe(0);
    const [kept, ...more] = await surveys();
    expect(more).toEqual([]);
    expect(kept).toMatchObject({ projectId: b, answers: { staticLevelM: 30 } });
    expect(kept?.id === shared).toBe(false);
  });

  it('leaves the id with the job whose survey the office already has', async () => {
    const { office, engine, a, b, save, surveys, waiting } = twoJobs();
    const shared = engine.newRecordId();
    await save(a, shared, { staticLevelM: 120 });
    await engine.syncOnce();
    office.setOnline(false);
    await save(b, shared, { staticLevelM: 30 });
    await save(a, shared, { staticLevelM: 95 });
    office.setOnline(true);
    await engine.syncOnce();
    expect(await waiting()).toBe(0);
    const kept = await surveys();
    expect(kept.find((s) => s.projectId === a)).toMatchObject({
      id: shared,
      answers: { staticLevelM: 95 },
    });
    expect(kept.find((s) => s.projectId === b)?.answers).toEqual({ staticLevelM: 30 });
  });
});
