import { Q } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { keepReceipt, type ClaimWork, type DraftLine } from '../capture/capture';
import { changeClaim, chooseVersion, handOverClaim, sendClaim } from '../capture/claims';
import { keptDrafts } from '../capture/drafts';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { sqliteDatabase, storeFolder, type StoreTrouble } from '../test/sqlite-database';
import { withUploads } from '../test/with-uploads';
import { createSyncEngine } from './engine';
import type { OutboxModel, PhotoModel } from './models';
import { SYNC_TABLES } from './schema';

// A write that a full phone refuses changes nothing, on the phone's own store: neither on the disk
// nor on the rows the app holds in memory, which is where the next sync and the next page read them.

logger.silence();
const folder = storeFolder();
let phones = 0;

async function phone() {
  phones += 1;
  const office = fakeOffice();
  let trouble: (step: string) => StoreTrouble | undefined = () => undefined;
  const store = await sqliteDatabase(`${folder}/refused-${String(phones)}.db`, (step) =>
    trouble(step),
  );
  const { database } = store;
  const transport = office.transport();
  const alone = createSyncEngine(database, transport, { owner: PERSON, now: office.now });
  const engine = withUploads(alone, transport.photos, { now: office.now });
  return {
    office,
    engine,
    /** The same without the uploader, which reads the rows again too. */
    alone,
    database,
    steps: store.steps,
    /** The phone is full for the next `times` transactions that `match`. */
    full(match: RegExp, times = 1) {
      const left = { times };
      trouble = (step) => {
        if (left.times === 0 || !match.test(step)) return undefined;
        left.times -= 1;
        return 'full';
      };
      return left;
    },
  };
}
type Phone = Awaited<ReturnType<typeof phone>>;

const line = async (p: Phone, amount: string, what: string): Promise<DraftLine> => ({
  id: p.engine.newRecordId(),
  category: 'fuel',
  spentOn: '27-11-2026',
  amount,
  description: what,
  receiptFileId: await keepReceipt(p.engine, {
    entityId: ENTITY,
    photo: {
      uri: `file:///${what}.jpg`,
      contentType: 'image/jpeg',
      size: 9,
      sha256: 'f'.repeat(64),
    },
    at: new Date(p.office.now()).toISOString(),
  }),
  projectId: null,
});

const recordAt = (p: Phone, id: string) =>
  p.office.records.get(id)?.record as { state: string; lines: { description: string }[] };
const spendsAt = (p: Phone, id: string) => recordAt(p, id).lines.map((l) => l.description);
const linesOf = (value: Record<string, unknown> | null) =>
  ((value?.lines ?? []) as { description: string }[]).map((l) => l.description);

/** Tea added here and Toll on the website, of one claim; both have reached nobody yet. */
async function crossed(sent: boolean) {
  const p = await phone();
  const diesel = await line(p, '640', 'Diesel');
  const id = p.engine.newRecordId();
  const work: ClaimWork = {
    claim: { id, entityId: ENTITY, known: false, lines: [diesel] },
    saved: null,
    localPhotos: [diesel.receiptFileId ?? ''],
  };
  changeClaim(p.engine, work, (now) => now);
  await handOverClaim(p.engine, id, { left: false });
  await p.engine.syncOnce();
  expect(spendsAt(p, id)).toEqual(['Diesel']);

  const tea = await line(p, '40', 'Tea');
  changeClaim(p.engine, work, (now) => ({
    ...now,
    claim: now.claim === null ? null : { ...now.claim, lines: [...now.claim.lines, tea] },
    localPhotos: [...now.localPhotos, tea.receiptFileId ?? ''],
  }));
  if (sent) {
    const [draft] = await keptDrafts(p.engine);
    await sendClaim(p.engine, draft?.value as ClaimWork);
  } else await handOverClaim(p.engine, id, { left: true });
  const record = recordAt(p, id);
  p.office.put('expense_claims', id, {
    ...record,
    lines: [
      ...record.lines,
      {
        ...record.lines[0],
        id: officeId(),
        description: 'Toll',
        receiptFileId: p.office.websiteReceipt(),
      },
    ],
  });
  return { p, id };
}

const question = async (p: Phone) => {
  const [item, ...more] = await p.engine.toCheck();
  if (item === undefined || more.length > 0) throw new Error('not one to check');
  return item;
};

describe('a phone that is full at one write', () => {
  it('still asks between two versions of a claim, and writes over neither', async () => {
    const { p, id } = await crossed(false);
    const left = p.full(/^update outbox$/);
    await p.engine.syncOnce().catch(() => undefined);
    expect(left.times).toBe(0);
    // It has room again: the question comes, and the website's spend is still there.
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
    const item = await question(p);
    expect(linesOf(item.input)).toEqual(['Diesel', 'Tea']);
    expect(linesOf(item.server)).toEqual(['Diesel', 'Toll']);
  });

  it.each([['mine'], ['theirs']] as const)(
    'keeps the question when it cannot keep the choice of %s, and the next press answers it',
    async (side) => {
      const { p, id } = await crossed(true);
      await p.engine.syncOnce();
      const before = await question(p);
      const shown = JSON.stringify([before.input, before.server, before.status, before.reason]);
      p.full(/^(update|delete) outbox/);
      await expect(chooseVersion(p.engine, before, side)).rejects.toThrow('full');
      const after = await question(p);
      expect(JSON.stringify([after.input, after.server, after.status, after.reason])).toBe(shown);
      await p.engine.syncOnce();
      expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
      await chooseVersion(p.engine, await question(p), side);
      await p.engine.syncOnce();
      expect(spendsAt(p, id)).toEqual(['Diesel', side === 'mine' ? 'Tea' : 'Toll']);
      expect(recordAt(p, id).state).toBe('submitted');
    },
  );

  it('sends the person’s own when theirs could not be kept and they then choose their own', async () => {
    const { p, id } = await crossed(true);
    await p.engine.syncOnce();
    p.full(/^(update|delete) outbox/);
    await expect(chooseVersion(p.engine, await question(p), 'theirs')).rejects.toThrow('full');
    await chooseVersion(p.engine, await question(p), 'mine');
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Tea']);
    expect(recordAt(p, id).state).toBe('submitted');
  });

  it('sends a command again whose answer it could not keep, and says nothing of it meanwhile', async () => {
    const p = await phone();
    const slotId = officeId();
    await p.engine.enqueue({
      recordId: slotId,
      collection: 'schedule_slots',
      name: 'projects.slot.done',
      input: { entityId: ENTITY, slotId, note: null },
    });
    p.full(/^update outbox$/);
    await p.engine.syncOnce().catch(() => undefined);
    expect(await p.engine.toCheck()).toEqual([]);
    const [waiting] = await p.engine.waitingCommands();
    expect(waiting).toMatchObject({ status: 'pending', reason: null });
    await p.engine.syncOnce();
    expect(await p.engine.toCheck()).toMatchObject([{ reason: 'record_removed' }]);
  });

  it('holds a photo as the store does when neither its place nor its removal could be kept', async () => {
    const p = await phone();
    const photo = async () => {
      const [row] = await p.database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
      return { lat: row?.position?.lat, reason: row?.lastReason };
    };
    const id = await p.engine.addPhoto({
      purpose: 'survey_photo',
      entityId: ENTITY,
      uri: 'file:///site.jpg',
      name: 'site.jpg',
      contentType: 'image/jpeg',
      size: 9,
      sha256: 'f'.repeat(64),
      takenAt: new Date(p.office.now()).toISOString(),
      placeComing: true,
    });
    const before = await photo();
    p.full(/^update photos$/, 2);
    await expect(p.engine.placePhoto(id, { lat: 26.4, lng: 74.6 })).rejects.toThrow('full');
    expect(await photo()).toEqual(before);
    await expect(p.engine.removePhoto(id)).rejects.toThrow('full');
    expect(await photo()).toEqual(before);
  });

  it('sends nothing while it cannot read again what the refused write left in memory', async () => {
    const { p, id } = await crossed(false);
    p.full(/^update outbox$/);
    const rows = p.database.get<OutboxModel>(SYNC_TABLES.outbox);
    const { underlyingAdapter: adapter } = p.database.adapter;
    const read = adapter.unsafeQueryRaw.bind(adapter);
    let broken = 2;
    adapter.unsafeQueryRaw = (query, answer) => {
      if (broken === 0) {
        read(query, answer);
        return;
      }
      broken -= 1;
      answer({ error: new Error('the disk cannot be read') });
    };
    // The hold's write is refused and its rows are not read; then the next sync cannot read either.
    await p.engine.syncOnce().catch(() => undefined);
    expect(broken).toBe(1);
    await expect(p.alone.syncOnce()).rejects.toThrow('cannot be read');
    expect(broken).toBe(0);
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
    await p.engine.syncOnce();
    expect(spendsAt(p, id)).toEqual(['Diesel', 'Toll']);
    expect((await question(p)).reason).toBe('field_newer_on_server');
    expect(await rows.query(Q.where('status', 'conflict')).fetchCount()).toBe(1);
  });
});
