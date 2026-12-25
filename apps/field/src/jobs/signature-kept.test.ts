import logger from '@nozbe/watermelondb/utils/common/logger';
import type { SignatureDraft } from '../capture/draft-kinds';
import { changeDraft, draftsWritten, keptDrafts } from '../capture/drafts';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import {
  ENTITY,
  fakeOffice,
  officeId,
  PERSON,
  projectRecord,
  slotRecord,
  stepRecord,
} from '../test/fake-office';
import { phoneFiles } from '../test/phone-files';
import {
  sqliteDatabase,
  storeFolder,
  type SqliteStore,
  type StoreTrouble,
} from '../test/sqlite-database';
import { withUploads } from '../test/with-uploads';
import { markVisitDone, recordSignature } from './job-actions';
import { readJobRecords } from './job-records';
import { signedOnPhone } from './next-work';

// One signature is one command, whatever is refused or cut short around it: on the phone's own
// store, each transaction in turn is refused by a full phone, or the last the app does.

logger.silence();
const folder = storeFolder();
let phones = 0;

const STROKES = [
  [
    { x: 10, y: 10 },
    { x: 90, y: 40 },
  ],
];

function jobToSign() {
  phones += 1;
  const path = `${folder}/signature-${String(phones)}.db`;
  const office = fakeOffice();
  const [siteId, projectId, stepId, slotId] = [officeId(), officeId(), officeId(), officeId()];
  office.put('projects', projectId, projectRecord(siteId));
  office.put('project_milestones', stepId, stepRecord(projectId, 1, 'handover'));
  office.put('schedule_slots', slotId, slotRecord(projectId, stepId, '2026-11-28T05:00:00.000Z'));
  const { files, inFolder, sending } = phoneFiles();
  let trouble: (step: string, count: number) => StoreTrouble | undefined = () => undefined;
  /** A run of the app over the same store and the same folder. */
  const open = async (): Promise<{ store: SqliteStore; engine: SyncEngine }> => {
    const store = await sqliteDatabase(path, (step, count) => trouble(step, count));
    const transport = office.transport();
    const engine = withUploads(
      createSyncEngine(store.database, transport, { owner: PERSON, now: office.now, files }),
      sending(transport.photos),
      { now: office.now, files },
    );
    return { store, engine };
  };
  const form = { kind: 'signature', projectId };
  return {
    office,
    inFolder,
    open,
    projectId,
    slotId,
    trouble: (plan: typeof trouble) => {
      trouble = plan;
    },
    async draw(engine: SyncEngine, signatureId?: string) {
      changeDraft<SignatureDraft>(engine, form, () => ({
        strokes: STROKES,
        name: 'Bhanwar Lal',
        ...(signatureId === undefined ? {} : { signatureId }),
      }));
      await draftsWritten(engine);
    },
    /** *Save the signature*, as the screen does it: whether the person is told that it is kept. */
    async accept(engine: SyncEngine): Promise<boolean> {
      const pad = (await keptDrafts(engine)).find((d) => d.kind === 'signature')?.value as
        SignatureDraft | undefined;
      if (pad === undefined) throw new Error('nothing on the pad');
      const signatureId = pad.signatureId ?? engine.newRecordId();
      changeDraft<SignatureDraft>(engine, form, () => ({ ...pad, signatureId }));
      try {
        await recordSignature(engine, files, {
          entityId: ENTITY,
          projectId,
          signatureId,
          handoverStepId: stepId,
          strokes: pad.strokes,
          pad: { width: 100, height: 50 },
          signerName: pad.name,
          position: undefined,
          at: new Date(office.now()).toISOString(),
        });
      } catch {
        return false;
      }
      changeDraft(engine, form, () => undefined);
      return true;
    },
  };
}

const commands = async (engine: SyncEngine) =>
  (await engine.database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch())
    .filter((c) => c.name === 'projects.handover.sign')
    .map((c) => c.input);
const signed = async (engine: SyncEngine, projectId: string) =>
  signedOnPhone(await readJobRecords(engine), projectId);

/** More transactions than a signature takes: the last cases meet no trouble. */
const TRANSACTIONS = Array.from({ length: 9 }, (_, i) => i + 1);

describe('a signature the phone had no room for, at one of its writes', () => {
  it.each(TRANSACTIONS.flatMap((n) => [1, 3].map((full): [number, number] => [n, full])))(
    'is sent once, and not when the person was told that it was not kept (write %i, %i full)',
    async (n, full) => {
      const job = jobToSign();
      const { store, engine } = await job.open();
      await engine.syncOnce();
      await job.draw(engine);
      const before = store.steps.length;
      job.trouble((_step, count) =>
        count >= before + n && count < before + n + full ? 'full' : undefined,
      );
      const told = await job.accept(engine);
      // Told that it was not kept, nothing of it goes; told that it was, it does.
      expect(await commands(engine)).toHaveLength(told ? 1 : 0);
      job.trouble(() => undefined);
      await engine.syncOnce();
      expect(job.office.signatures.size).toBe(told ? 1 : 0);
      // They free some space and press again, as the page says.
      if (!told) expect(await job.accept(engine)).toBe(true);
      expect(await signed(engine, job.projectId)).toBeDefined();
      // And go on with their day: nothing they do after it waits behind it.
      await markVisitDone(engine, { entityId: ENTITY, slotId: job.slotId });
      for (let i = 0; i < 3; i += 1) {
        job.office.advance(61_000);
        await engine.syncOnce();
      }
      expect(job.office.signatures.size).toBe(1);
      expect(job.office.effects.map((e) => e.name)).toEqual([
        'projects.handover.sign',
        'projects.slot.done',
      ]);
      expect(await engine.toCheck()).toEqual([]);
      expect(await engine.waitingCommands()).toEqual([]);
      expect(await signed(engine, job.projectId)).toMatchObject({
        state: 'sent',
        signerName: 'Bhanwar Lal',
      });
    },
  );
});

describe('a signature accepted twice', () => {
  it.each([
    ['before', false],
    ['after', true],
  ] as const)('is one, %s the first has reached the office', async (_when, sent) => {
    const job = jobToSign();
    const { engine } = await job.open();
    await engine.syncOnce();
    await job.draw(engine);
    expect(await job.accept(engine)).toBe(true);
    const [first] = await commands(engine);
    if (sent) await engine.syncOnce();
    // The pad comes back with the id it was accepted under.
    await job.draw(engine, String(first?.signatureId));
    expect(await job.accept(engine)).toBe(true);
    expect(await commands(engine)).toHaveLength(1);
    await engine.syncOnce();
    job.office.advance(61_000);
    await engine.syncOnce();
    expect(job.office.signatures.size).toBe(1);
    expect(await engine.toCheck()).toEqual([]);
    expect(await engine.waitingCommands()).toEqual([]);
  });
});

describe('the app closed at one of the writes of a signature', () => {
  it.each(
    TRANSACTIONS.flatMap((n) =>
      (['closedBefore', 'closedAfter'] as const).map((when): [number, StoreTrouble] => [n, when]),
    ),
  )('leaves it on the pad, or kept and shown as signed (write %i, %s)', async (n, when) => {
    const job = jobToSign();
    const first = await job.open();
    await first.engine.syncOnce();
    await job.draw(first.engine);
    const before = first.store.steps.length;
    job.trouble((_step, count) => (count === before + n ? when : undefined));
    void job.accept(first.engine);
    // Everything that run would still have done.
    await new Promise((resolve) => setTimeout(resolve, 25));
    first.store.close();
    job.trouble(() => undefined);

    const { engine } = await job.open();
    const onPad = (await keptDrafts(engine)).some((d) => d.kind === 'signature');
    expect(await commands(engine)).toHaveLength(onPad ? 0 : 1);
    if (onPad) expect(await job.accept(engine)).toBe(true);
    expect(await signed(engine, job.projectId)).toMatchObject({ signerName: 'Bhanwar Lal' });
    job.office.advance(61_000);
    await engine.syncOnce();
    expect(job.office.signatures.size).toBe(1);
    expect(await signed(engine, job.projectId)).toMatchObject({ state: 'sent' });
    expect(await engine.waitingCommands()).toEqual([]);
  });
});

describe('a signature the office took', () => {
  it('goes on as signed when the phone is full as the answer comes', async () => {
    const job = jobToSign();
    const { store, engine } = await job.open();
    await engine.syncOnce();
    await job.draw(engine);
    expect(await job.accept(engine)).toBe(true);
    let full = 0;
    job.trouble((step) => {
      if (!step.includes('jobs.signed') && !step.includes('project_signatures')) return undefined;
      full += 1;
      return full === 1 ? 'full' : undefined;
    });
    await engine.syncOnce().catch(() => undefined);
    expect(full).toBe(1);
    expect(store.open()).toBe(true);
    expect(await signed(engine, job.projectId)).toBeDefined();
    job.office.advance(61_000);
    await engine.syncOnce();
    expect(job.office.signatures.size).toBe(1);
    expect(await signed(engine, job.projectId)).toMatchObject({
      state: 'sent',
      signerName: 'Bhanwar Lal',
    });
    expect(await engine.waitingCommands()).toEqual([]);
  });

  it('stays signed when a second one of the same job is refused and taken off the list', async () => {
    const job = jobToSign();
    const { engine } = await job.open();
    await engine.syncOnce();
    await job.draw(engine);
    await job.accept(engine);
    await engine.syncOnce();
    const first = await signed(engine, job.projectId);
    expect(first).toMatchObject({ state: 'sent' });

    job.office.advance(60_000);
    await job.draw(engine);
    await job.accept(engine);
    // Its picture leaves the phone before it is sent.
    for (const uri of [...job.inFolder]) job.inFolder.delete(uri);
    await engine.syncOnce();
    await engine.syncOnce();
    const [refused] = await engine.toCheck();
    expect(refused?.reason).toBe('photo_missing');
    await engine.resolve(refused?.id ?? '', 'theirs');
    expect(await signed(engine, job.projectId)).toEqual(first);
  });
});
