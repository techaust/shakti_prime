import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { AppUpdateRequiredError, createSyncEngine, type SyncEngine } from '../sync/engine';
import type { OutboxModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';
import { t } from '../i18n';
import { describeConflict } from '../sync/describe';
import { ENTITY, fakeOffice, officeId, PERSON } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { withUploads } from '../test/with-uploads';
import type { Position } from './capture';
import { recordCheckIn, sendLeftCheckIns } from './check-in';
import { closeDrafts, keptDrafts } from './drafts';

// A check-in is kept from the shutter on: whatever happens while the phone finds the place, it
// reaches the office once, with the time of the photo.

logger.silence();
const HERE = { lat: 26.4508, lng: 74.6399, accuracyM: 12 };
const AT = '2026-11-28T04:30:00.000Z';
let n = 0;

function phone(blocked = () => false) {
  n += 1;
  const office = fakeOffice();
  const database = memoryDatabase(`check-in-${String(n)}`);
  const engineOf = (owner = PERSON) =>
    createSyncEngine(database, office.transport(), { owner, now: office.now, blocked });
  return { office, database, engineOf };
}

/** The place, which the phone is still finding until it is answered. */
function finding() {
  let found: (position: Position | undefined) => void = () => undefined;
  const position = new Promise<Position | undefined>((resolve) => {
    found = resolve;
  });
  return { position, found };
}

const checkIn = (engine: SyncEngine, position: Parameters<typeof recordCheckIn>[1]['position']) =>
  recordCheckIn(engine, {
    type: 'site_in',
    entityId: ENTITY,
    photo: {
      uri: 'file:///photos/selfie.jpg',
      contentType: 'image/jpeg',
      size: 120_000,
      sha256: 'f'.repeat(64),
    },
    position,
    at: AT,
    visit: VISIT,
  });
const VISIT = { projectId: officeId(), siteId: officeId() };

const outbox = (database: Database) =>
  database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
/** Until the draft is there: the photo is kept first. */
async function underWay(engine: SyncEngine, count = 1) {
  for (let tries = 0; tries < 100; tries += 1) {
    const drafts = await keptDrafts(engine);
    if (drafts.length === count) return drafts;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error('no draft');
}

describe('a check-in under way', () => {
  it('is kept on the phone while the place is found, then goes with it', async () => {
    const { database, engineOf } = phone();
    const engine = engineOf();
    const { position, found } = finding();
    const made = checkIn(engine, position);
    const [draft] = await underWay(engine);
    expect(draft?.value).toMatchObject({ type: 'site_in', at: AT, visit: VISIT });
    expect(await outbox(database)).toHaveLength(0);
    found(HERE);
    const id = await made;
    expect(draft?.kind).toBe(`check-in:${id}`);
    const [row] = await outbox(database);
    expect(row?.input).toMatchObject({ id, at: AT, geo: HERE, ...VISIT });
    expect(row?.photos).toEqual([row?.input.selfieFileId]);
    expect(await keptDrafts(engine)).toEqual([]);
  });

  it('goes without a place when the phone cannot read one', async () => {
    const { database, engineOf } = phone();
    await checkIn(engineOf(), Promise.reject(new Error('no provider')));
    const [row] = await outbox(database);
    expect(row?.input).not.toHaveProperty('geo');
  });

  it('is sent once at the next start when the app was closed, with its time and no place', async () => {
    const { office, database, engineOf } = phone();
    const engine = engineOf();
    const lost = finding();
    void checkIn(engine, lost.position);
    const [draft] = await underWay(engine);
    await settled(database);
    // Closed: nothing of this run goes on. What was written is what the next one reads.
    const kept = await database.localStorage.get<Record<string, unknown>>(`drafts.${PERSON}`);
    const next = memoryDatabase(`check-in-next-${String(n)}`);
    await next.write(() =>
      next.localStorage.set(`drafts.${PERSON}`, renamed(kept ?? {}, draft?.kind ?? '')),
    );
    const again = createSyncEngine(next, office.transport(), { owner: PERSON, now: office.now });
    expect(await sendLeftCheckIns(again)).toBe(1);
    expect(await sendLeftCheckIns(again)).toBe(0);
    const [row, ...more] = await outbox(next);
    expect(more).toEqual([]);
    expect(row?.input).toMatchObject({ at: AT, type: 'site_in', ...VISIT });
    expect(row?.input).not.toHaveProperty('geo');
    expect(await keptDrafts(again)).toEqual([]);
    lost.found(undefined);
  });

  it('is not sent a second time by the lock’s new engine while its place is still found', async () => {
    const { database, engineOf } = phone();
    const engine = engineOf();
    const { position, found } = finding();
    const made = checkIn(engine, position);
    await underWay(engine);
    expect(await sendLeftCheckIns(engineOf())).toBe(0);
    found(HERE);
    await made;
    expect((await outbox(database)).map((r) => r.input.geo)).toEqual([HERE]);
  });

  it('keeps two apart, and the draft of one the phone cannot keep as a command, with its place', async () => {
    let blocked = false;
    const { database, engineOf } = phone(() => blocked);
    const engine = engineOf();
    const [first, second] = [finding(), finding()];
    const made = [checkIn(engine, first.position), checkIn(engine, second.position)];
    await underWay(engine, 2);
    first.found(HERE);
    await made[0];
    blocked = true;
    second.found(HERE);
    const id = await made[1];
    const [left, ...more] = await keptDrafts(engine);
    expect(more).toEqual([]);
    expect(left?.value).toMatchObject({ id, at: AT, position: HERE });
    expect(await outbox(database)).toHaveLength(1);
    // It goes when the phone can, as it was: once, with the place found then.
    blocked = false;
    expect(await sendLeftCheckIns(engine)).toBe(1);
    expect(await sendLeftCheckIns(engine)).toBe(0);
    expect((await outbox(database)).map((r) => r.input.geo)).toEqual([HERE, HERE]);
    expect(await keptDrafts(engine)).toEqual([]);
  });

  it('stays for the next time when the app must be updated first', async () => {
    let blocked = true;
    const { database, engineOf } = phone(() => blocked);
    const id = officeId();
    const value = { id, type: 'office_out', entityId: ENTITY, at: AT, photoId: officeId() };
    await database.write(() =>
      database.localStorage.set(`drafts.${PERSON}`, {
        [`check-in:${id}:`]: { kind: `check-in:${id}`, projectId: null, value },
      }),
    );
    await expect(sendLeftCheckIns(engineOf())).rejects.toBeInstanceOf(AppUpdateRequiredError);
    expect(await keptDrafts(engineOf())).toHaveLength(1);
    blocked = false;
    expect(await sendLeftCheckIns(engineOf())).toBe(1);
    // Closed between the command and the draft: the command is the same check-in.
    closeDrafts(database);
    await database.write(() =>
      database.localStorage.set(`drafts.${PERSON}`, {
        [`check-in:${id}:`]: { kind: `check-in:${id}`, projectId: null, value },
      }),
    );
    expect(await sendLeftCheckIns(engineOf())).toBe(0);
    expect(await outbox(database)).toHaveLength(1);
  });
});

describe('a check-in whose photo the office cleared', () => {
  it('is refused with what to do: take the photo again', async () => {
    const { office, engineOf } = phone();
    const engine = withUploads(engineOf(), office.transport().photos, { now: office.now });
    await checkIn(engine, Promise.resolve(HERE));
    // The photo lands, and what names it does not come for weeks.
    await engine.uploader.runOnce(true);
    const [upload] = [...office.uploads.values()];
    office.checkFile(upload?.fileId ?? '', 'rejected');
    await engine.syncOnce();
    const [item, ...more] = await engine.toCheck();
    expect(more).toEqual([]);
    expect(item).toMatchObject({ status: 'rejected', reason: 'attendance_selfie_missing' });
    if (item === undefined) return;
    expect(t(describeConflict(item).why)).toMatch(/Take the photo again and check in\.$/);
  });
});

/** The check-in under a new id: in one process, the first run still counts the old one as its own. */
function renamed(kept: Record<string, unknown>, kind: string) {
  const [, id = ''] = kind.split(':');
  return JSON.parse(JSON.stringify(kept).replaceAll(id, officeId())) as Record<string, unknown>;
}

/** Until the drafts are written to the phone's store. */
async function settled(database: Database) {
  for (let tries = 0; tries < 100; tries += 1) {
    if ((await database.localStorage.get(`drafts.${PERSON}`)) !== undefined) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  throw new Error('no draft written');
}
