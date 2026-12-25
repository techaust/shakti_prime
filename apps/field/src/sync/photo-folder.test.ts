import logger from '@nozbe/watermelondb/utils/common/logger';
import { keepReceipt, type ClaimWork, type DraftLine } from '../capture/capture';
import {
  changeClaim,
  claimRows,
  handOverClaim,
  refusedChanges,
  sendClaim,
  waitingClaims,
} from '../capture/claims';
import { changeDraft, draftsWritten, keptDrafts } from '../capture/drafts';
import type { PhotoFiles } from '../jobs/photo-files';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { phoneFiles } from '../test/phone-files';
import { sqliteDatabase, storeFolder, type StoreTrouble } from '../test/sqlite-database';
import { withUploads } from '../test/with-uploads';
import { createSyncEngine, forgetRecords, type NewPhoto } from './engine';
import type { PhotoModel } from './models';
import { SYNC_TABLES } from './schema';

// What stays on the phone of the photos taken: a file that no photo here waits to send goes as the
// app starts and once a day, a receipt stays until its claim is at the office, and a photo taken
// off leaves nothing. On the phone's own store, closed or full between any two of its writes.

logger.silence();
const folder = storeFolder();
const DAY = 24 * 60 * 60_000;
const SECOND = '01a21d7b-ba63-77bb-afdc-c19e89ace56c';
let phones = 0;

function phone() {
  phones += 1;
  const path = `${folder}/folder-${String(phones)}.db`;
  const office = fakeOffice();
  const { files, inFolder, sending } = phoneFiles();
  let trouble: (step: string) => StoreTrouble | undefined = () => undefined;
  /** A run of the app over the same store and folder, with nothing of the last run in memory. */
  const open = async (owner = PERSON) => {
    const own: PhotoFiles = {
      keep: (...args) => files.keep(...args),
      write: (...args) => files.write(...args),
      drop: (uri) => {
        files.drop(uri);
      },
      list: () => files.list(),
    };
    const store = await sqliteDatabase(path, (step) => trouble(step));
    const transport = office.transport(owner);
    const uploads = { ...sending(transport.photos) };
    const engine = withUploads(
      createSyncEngine(store.database, transport, { owner, now: office.now, files: own }),
      uploads,
      { now: office.now, files: own },
    );
    return { ...store, engine, uploads, files: own };
  };
  return {
    office,
    inFolder,
    files,
    open,
    trouble: (plan: typeof trouble) => {
      trouble = plan;
    },
    names: () => [...inFolder].map((uri) => uri.slice(uri.lastIndexOf('-') + 1)).sort(),
  };
}
type Phone = ReturnType<typeof phone>;
type Run = Awaited<ReturnType<Phone['open']>>;

const taken = (
  p: Phone,
  name: string,
  purpose: NewPhoto['purpose'] = 'survey_photo',
): NewPhoto => ({
  purpose,
  entityId: ENTITY,
  uri: `file:///cache/${name}`,
  name,
  contentType: 'image/jpeg',
  size: 9,
  sha256: 'f'.repeat(64),
  takenAt: new Date(p.office.now()).toISOString(),
});
const rows = ({ database }: Run) => database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();

describe('the folder of the photos', () => {
  it('holds no file of a photo a full phone could not keep, however often it is tried', async () => {
    const p = phone();
    const run = await p.open();
    p.trouble((step) => (step === 'insert photos' ? 'full' : undefined));
    for (const name of ['a.jpg', 'b.jpg', 'c.jpg']) {
      await expect(run.engine.addPhoto(taken(p, name))).rejects.toThrow('full');
    }
    expect(p.names()).toEqual([]);
  });

  it('loses a file whose row the closed app never kept, as the app starts again', async () => {
    const p = phone();
    const run = await p.open();
    await run.engine.addPhoto(taken(p, 'kept.jpg'));
    p.trouble((step) => (step === 'insert photos' ? 'closedBefore' : undefined));
    void run.engine.addPhoto(taken(p, 'left.jpg'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(p.names()).toEqual(['kept.jpg', 'left.jpg']);
    p.trouble(() => undefined);
    // With no signal too.
    p.office.setOnline(false);
    const next = await p.open();
    // (The uploader has no signal; the sync looks through the folder first.)
    await createSyncEngine(next.database, p.office.transport(), {
      owner: PERSON,
      now: p.office.now,
      files: next.files,
    }).syncOnce();
    expect(p.names()).toEqual(['kept.jpg']);
  });

  it('loses a file the app was closed on between the office’s yes and its removal', async () => {
    const p = phone();
    const run = await p.open();
    await run.engine.addPhoto(taken(p, 'sent.jpg'));
    const drop = p.files.drop.bind(p.files);
    p.files.drop = () => undefined;
    await run.engine.uploader.runOnce(true);
    p.files.drop = drop;
    expect((await rows(run))[0]?.fileId).not.toBeNull();
    expect(p.names()).toEqual(['sent.jpg']);
    run.close();
    await (await p.open()).engine.syncOnce();
    expect(p.names()).toEqual([]);
  });

  it('is looked through once a day while the app stays open, and never over a photo being kept', async () => {
    const p = phone();
    const run = await p.open();
    // One engine, with no uploader beside it: the photos stay to be sent.
    const engine = createSyncEngine(run.database, p.office.transport(), {
      owner: PERSON,
      now: p.office.now,
      files: run.files,
    });
    await engine.syncOnce();
    p.inFolder.add('file:///documents/photos/x-old.jpg');
    await engine.syncOnce();
    expect(p.names()).toEqual(['old.jpg']);

    // A photo is being kept: its file is there, its row not yet.
    let kept: () => void = () => undefined;
    const keep = p.files.keep.bind(p.files);
    p.files.keep = async (uri, name) => {
      const to = await keep(uri, name);
      await new Promise<void>((resolve) => {
        kept = resolve;
      });
      return to;
    };
    const adding = engine.addPhoto(taken(p, 'new.jpg'));
    await new Promise((resolve) => setTimeout(resolve, 5));
    p.office.advance(DAY);
    await engine.syncOnce();
    expect(p.names()).toEqual(['new.jpg', 'old.jpg']);
    kept();
    await adding;
    await engine.syncOnce();
    expect(p.names()).toEqual(['new.jpg']);
  });

  it('keeps the photos of everyone who used the phone until they are sent', async () => {
    const p = phone();
    const first = await p.open();
    await first.engine.addPhoto(taken(p, 'hers.jpg'));
    await forgetRecords(first.database, p.office.now());
    first.close();
    const second = await p.open(SECOND);
    await second.engine.syncOnce();
    expect(p.names()).toEqual(['hers.jpg']);
  });
});

describe('a photo taken off the phone', () => {
  it('leaves no row with its time and place, once nothing names it', async () => {
    const p = phone();
    const run = await p.open();
    const [off, named] = [
      await run.engine.addPhoto(taken(p, 'off.jpg')),
      await run.engine.addPhoto(taken(p, 'named.jpg')),
    ];
    const visit = officeId();
    await run.engine.enqueue({
      recordId: visit,
      collection: 'material_issues',
      name: 'inventory.dispatch.arrive',
      input: { entityId: ENTITY, dispatchId: visit, arrivalPhotoFileId: named },
      photos: [named],
    });
    await run.engine.removePhoto(off);
    await run.engine.removePhoto(named);
    run.close();
    const next = await p.open();
    await next.engine.syncOnce();
    // What a change to check names stays with it: it says that the photo is gone.
    expect((await rows(next)).map((r) => r.id)).toEqual([named]);
    expect((await next.engine.toCheck()).map((c) => c.reason)).toEqual(['photo_missing']);
  });

  it('goes at a sign-out, and as it was on its way to the office', async () => {
    const p = phone();
    const run = await p.open();
    const id = await run.engine.addPhoto(taken(p, 'off.jpg'));
    const send = run.uploads.send.bind(run.uploads);
    run.uploads.send = async (...args) => {
      await run.engine.removePhoto(id);
      return send(...args);
    };
    await run.engine.uploader.runOnce(true);
    await forgetRecords(run.database, p.office.now());
    expect(await rows(run)).toEqual([]);
    expect(p.names()).toEqual([]);
  });
});

describe('the receipt of a claim that is still on the phone', () => {
  /** A claim of one spend, typed and left on the phone, its receipt with the office. */
  async function typed() {
    const p = phone();
    const run = await p.open();
    const receipt = await keepReceipt(run.engine, {
      entityId: ENTITY,
      photo: { ...taken(p, 'bill.jpg'), contentType: 'image/jpeg' },
      at: new Date(p.office.now()).toISOString(),
    });
    const line: DraftLine = {
      id: run.engine.newRecordId(),
      category: 'fuel',
      spentOn: '27-11-2026',
      amount: '640',
      description: 'Diesel',
      receiptFileId: receipt,
      projectId: null,
    };
    const id = run.engine.newRecordId();
    const work: ClaimWork = {
      claim: { id, entityId: ENTITY, known: false, lines: [line] },
      saved: null,
      localPhotos: [receipt],
    };
    changeClaim(run.engine, work, (now) => now);
    await draftsWritten(run.engine);
    await run.engine.syncOnce();
    const [upload] = [...p.office.uploads.values()];
    if (upload === undefined) throw new Error('the receipt is not at the office');
    return { p, run, id, work, receipt, fileId: upload.fileId };
  }
  const claimAt = (p: Phone, id: string) =>
    p.office.records.get(id)?.record as
      { state: string; lines: { receiptFileId: string }[] } | undefined;

  it('has its own copy until the claim is at the office, and none after', async () => {
    const { p, run, id, work } = await typed();
    expect(p.names()).toHaveLength(1);
    run.close();
    const next = await p.open();
    await next.engine.syncOnce();
    expect(p.names()).toHaveLength(1);
    await sendClaim(next.engine, work);
    await next.engine.syncOnce();
    expect(claimAt(p, id)?.state).toBe('submitted');
    expect(p.names()).toEqual([]);
  });

  it('goes with the next sync when the app was closed as the claim got there', async () => {
    const { p, run, id, work } = await typed();
    await sendClaim(run.engine, work);
    // Closed as the office's answer is written down: what was sent waits for the pull that shows it.
    p.trouble((step) => (step.includes('expense_claims') ? 'closedBefore' : undefined));
    void run.engine.syncOnce().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(run.open()).toBe(false);
    p.trouble(() => undefined);
    expect(claimAt(p, id)?.state).toBe('submitted');
    expect(p.names()).toHaveLength(1);
    await (await p.open()).engine.syncOnce();
    expect(p.names()).toEqual([]);
  });

  it('goes again with the claim when the office cleared it after 60 days', async () => {
    const { p, run, id, work, fileId } = await typed();
    p.office.advance(61 * DAY);
    p.office.clearUnused(fileId);
    await sendClaim(run.engine, work);
    for (let i = 0; i < 3; i += 1) await run.engine.syncOnce();
    // Nothing was asked of the person.
    expect(await run.engine.toCheck()).toEqual([]);
    expect(p.office.uploads.size).toBe(2);
    const claim = claimAt(p, id);
    expect(claim).toMatchObject({ state: 'submitted' });
    expect(claim?.lines[0]?.receiptFileId).not.toBe(fileId);
    expect(p.names()).toEqual([]);
  });

  it('is asked for once more when it is gone from the phone too', async () => {
    const { p, run, work, fileId } = await typed();
    p.office.advance(61 * DAY);
    p.office.clearUnused(fileId);
    p.inFolder.clear();
    await sendClaim(run.engine, work);
    for (let i = 0; i < 3; i += 1) await run.engine.syncOnce();
    expect((await run.engine.toCheck()).map((c) => c.reason)).toEqual(['expense_receipt_missing']);
    expect(p.office.uploads.size).toBe(1);
    const [row] = claimRows({
      office: [],
      waiting: await waitingClaims(run.engine),
      refused: await refusedChanges(run.engine),
      drafts: [],
    });
    expect(row?.standing).toBe('refused');
  });

  it('is not sent again when the office refused it as it came, nor for good', async () => {
    const { p, run, id, work, fileId } = await typed();
    // Its checks refuse it within the hour: the same photo would be refused again.
    p.office.advance(60 * 60_000);
    p.office.clearUnused(fileId);
    await handOverClaim(run.engine, id, { left: true });
    await run.engine.syncOnce();
    expect((await run.engine.toCheck()).map((c) => c.reason)).toEqual(['expense_receipt_missing']);
    expect(p.office.uploads.size).toBe(1);

    // Sent again after 60 days and refused as it came again, it is the person's.
    const later = await typed();
    later.p.office.advance(61 * DAY);
    later.p.office.clearUnused(later.fileId);
    await sendClaim(later.run.engine, later.work);
    await later.run.engine.syncOnce();
    await later.run.engine.uploader.runOnce(true);
    const again = [...later.p.office.uploads.values()].at(-1);
    later.p.office.clearUnused(again?.fileId ?? '');
    for (let i = 0; i < 3; i += 1) await later.run.engine.syncOnce();
    expect(later.p.office.uploads.size).toBe(2);
    expect((await later.run.engine.toCheck()).map((c) => c.reason)).toEqual([
      'expense_receipt_missing',
    ]);
    expect(work).toBeDefined();
  });

  it('goes with the claim the person gives up, or that waits 30 days for them after a sign-out', async () => {
    const { p, run, work } = await typed();
    await forgetRecords(run.database, p.office.now());
    run.close();
    const second = await p.open(SECOND);
    await second.engine.syncOnce();
    expect(p.names()).toHaveLength(1);
    p.office.advance(31 * DAY);
    await second.engine.syncOnce();
    expect(p.names()).toEqual([]);
    const id = work.claim?.id ?? '';
    changeDraft(second.engine, { kind: `claim:${id}`, projectId: null }, () => undefined);
    expect(await keptDrafts(second.engine)).toEqual([]);
  });
});
