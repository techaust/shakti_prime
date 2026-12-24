import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { NO_CLAIM, type ClaimWork, type Position } from '../capture/capture';
import { recordCheckIn, sendLeftCheckIns } from '../capture/check-in';
import { claimKind } from '../capture/draft-kinds';
import { draftsKey, LEFT_DRAFTS_MS } from '../capture/draft-people';
import { changeDraft, closeDrafts, dropOldDrafts, keptDrafts } from '../capture/drafts';
import {
  ENTITY,
  fakeOffice,
  milestoneRecord,
  officeId,
  PERSON,
  projectRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { withUploads } from '../test/with-uploads';
import { createSyncEngine, forgetRecords, type SyncEngine } from './engine';
import type { AttendanceEventModel, OutboxModel, PhotoModel } from './models';
import { SYNC_TABLES } from './schema';

// One phone, two people (docs/07-security.md §2, Mobile): the second never reads the first's
// check-ins, claims, unsaved work or colleagues' names, and what the first had not sent is there
// for them, and goes once, when they are back.

logger.silence();
const SECOND = '01a21d7b-ba63-77bb-afdc-c19e89ace56c';
const COLLEAGUE = '01a21d7b-ba63-77bb-afdc-c19e89ace56b';
const NAME = 'Sunita Devi';
const AT = '2026-11-28T04:30:00.000Z';
let n = 0;

function sharedPhone(first: FakeOffice, second = fakeOffice()) {
  n += 1;
  const database = memoryDatabase(`shared-${String(n)}`);
  const engineOf = (owner: string): SyncEngine => {
    const office = owner === PERSON ? first : second;
    const transport = office.transport(owner);
    return withUploads(
      createSyncEngine(database, transport, { owner, now: first.now }),
      transport.photos,
      { now: first.now },
    );
  };
  return { database, engineOf };
}

/** Every row the store holds, as one text. */
async function everything(database: Database): Promise<string> {
  const rows = await Promise.all(
    Object.values(SYNC_TABLES).map(async (table) =>
      (await database.get(table).query().fetch()).map((row) => row._raw),
    ),
  );
  return JSON.stringify(rows);
}
const count = (database: Database, table: string) => database.get(table).query().fetchCount();
const picture = {
  uri: 'file:///photos/selfie.jpg',
  contentType: 'image/jpeg',
  size: 120_000,
  sha256: 'f'.repeat(64),
};
const checkIn = (engine: SyncEngine, position: Position | Promise<Position> | undefined) =>
  recordCheckIn(engine, { type: 'office_in', entityId: ENTITY, photo: picture, position, at: AT });

const checkInRecord = (occurredAt: string) => ({
  entityId: ENTITY,
  type: 'office_in',
  occurredAt,
  attendanceSiteId: null,
  projectId: null,
  siteId: null,
});
const claimRecord = () => ({
  entityId: ENTITY,
  claimNo: null,
  state: 'rejected',
  total: '640.50',
  submittedAt: AT,
  rejectionReason: 'The bill is of another month.',
  createdAt: AT,
  lines: [],
});

/** The first person's day at the office: two check-ins, a claim turned down, a colleague's step. */
function dayOf(office: FakeOffice) {
  const [checkInId, projectId, stepId] = [officeId(), officeId(), officeId()];
  office.put('attendance_events', checkInId, checkInRecord(AT));
  office.put('attendance_events', officeId(), checkInRecord('2026-11-27T04:30:00.000Z'));
  office.put('expense_claims', officeId(), claimRecord());
  office.put('projects', projectId, projectRecord(officeId()));
  office.put('project_milestones', stepId, {
    ...milestoneRecord(projectId, 1),
    state: 'done',
    doneAt: AT,
    doneBy: COLLEAGUE,
    doneByName: NAME,
  });
  return { checkInId, projectId, stepId };
}

describe('the person’s own check-ins on the phone', () => {
  it('come with a sync, by the time they were made, and leave when the office drops them', async () => {
    const office = fakeOffice();
    const { checkInId } = dayOf(office);
    const { database, engineOf } = sharedPhone(office);
    const engine = engineOf(PERSON);
    await engine.syncOnce();
    const table = database.get<AttendanceEventModel>(SYNC_TABLES.attendanceEvents);
    const rows = await table.query().fetch();
    expect(rows.map((r) => r._getRaw('occurred_at')).sort()).toEqual([
      '2026-11-27T04:30:00.000Z',
      AT,
    ]);
    expect((await table.find(checkInId)).record).toEqual(checkInRecord(AT));
  });
});

const ENDS: Readonly<Record<string, (database: Database, second: SyncEngine) => Promise<unknown>>> =
  {
    'a sign-out': (database) => forgetRecords(database),
    'another person’s sync, with no sign-out before it': (_database, second) => second.syncOnce(),
  };

describe('a second person on the phone', () => {
  for (const [way, end] of Object.entries(ENDS)) {
    it(`finds nothing of the first after ${way}`, async () => {
      const office = fakeOffice();
      const { projectId, stepId } = dayOf(office);
      const { database, engineOf } = sharedPhone(office);
      const first = engineOf(PERSON);
      await first.syncOnce();
      // A colleague did the step while this phone's own change waited: the office's record of it.
      await first.enqueue({
        recordId: stepId,
        collection: 'project_milestones',
        name: 'projects.milestone.complete',
        input: { entityId: ENTITY, projectId, milestoneKey: 'step_1' },
      });
      await first.syncOnce();
      const [toCheck] = await first.toCheck();
      expect(toCheck?.server).toMatchObject({ doneByName: NAME, state: 'done' });
      expect(await everything(database)).toContain(NAME);

      const second = engineOf(SECOND);
      await end(database, second);
      expect(await count(database, SYNC_TABLES.attendanceEvents)).toBe(0);
      expect(await count(database, SYNC_TABLES.expenseClaims)).toBe(0);
      expect(await everything(database)).not.toContain(NAME);
      await second.syncOnce();
      expect(await second.toCheck()).toEqual([]);
      expect(await count(database, SYNC_TABLES.attendanceEvents)).toBe(0);

      // The first is back: the change waits for their choice, and the names come with the pull.
      const back = engineOf(PERSON);
      const [still] = await back.toCheck();
      expect(still).toMatchObject({ reason: 'state_changed', server: { state: 'done' } });
      await back.syncOnce();
      expect(await count(database, SYNC_TABLES.attendanceEvents)).toBe(2);
      expect(await everything(database)).toContain(NAME);
    });
  }

  it('leaves no name in an answer that lands after the sign-out', async () => {
    const office = fakeOffice();
    const { projectId, stepId } = dayOf(office);
    const { database } = sharedPhone(office);
    const transport = office.transport(PERSON);
    const engine = createSyncEngine(
      database,
      {
        ...transport,
        async push(key, commands) {
          const answer = await transport.push(key, commands);
          await forgetRecords(database);
          return answer;
        },
      },
      { owner: PERSON, now: office.now },
    );
    await engine.enqueue({
      recordId: stepId,
      collection: 'project_milestones',
      name: 'projects.milestone.complete',
      input: { entityId: ENTITY, projectId, milestoneKey: 'step_1' },
    });
    await engine.syncOnce();
    const [row] = await database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
    expect(row?.status).toBe('conflict');
    expect(await everything(database)).not.toContain(NAME);
  });

  it('reads none of the first’s claims and check-ins under way, which wait and go once', async () => {
    const office = fakeOffice();
    const secondOffice = fakeOffice();
    const { database, engineOf } = sharedPhone(office, secondOffice);
    const first = engineOf(PERSON);
    await first.syncOnce();
    const claim = (description: string): ClaimWork => ({
      ...NO_CLAIM,
      claim: {
        id: officeId(),
        entityId: ENTITY,
        known: false,
        lines: [
          {
            id: officeId(),
            category: 'fuel',
            spentOn: '2026-11-27',
            amount: '640',
            description,
            receiptFileId: null,
            projectId: null,
          },
        ],
      },
    });
    const claims = [claim('Diesel'), claim('Toll')];
    for (const work of claims) {
      const form = { kind: claimKind(work.claim?.id ?? ''), projectId: null };
      changeDraft<ClaimWork>(first, form, () => work);
    }
    // One check-in made with no signal, and one whose place is still being found.
    office.setOnline(false);
    const made = await checkIn(first, undefined);
    let found: (position: Position) => void = () => undefined;
    const placed = checkIn(
      first,
      new Promise((resolve) => {
        found = resolve;
      }),
    );
    while ((await keptDrafts(first)).length < 3) await new Promise((r) => setTimeout(r, 1));

    await forgetRecords(database);
    const second = engineOf(SECOND);
    await second.syncOnce();
    expect(await keptDrafts(second)).toEqual([]);
    expect(await second.waitingCommands()).toEqual([]);
    expect(await sendLeftCheckIns(second)).toBe(0);
    // The place is found with the second signed in: the check-in is still the first's.
    found({ lat: 26.4508, lng: 74.6399, accuracyM: 12 });
    const under = await placed;
    await second.syncOnce();
    expect(secondOffice.effects).toEqual([]);
    expect(await second.waitingCommands()).toEqual([]);

    office.setOnline(true);
    const back = engineOf(PERSON);
    expect((await keptDrafts(back)).map((d) => d.value)).toEqual(claims);
    await back.syncOnce();
    await back.syncOnce();
    expect(office.effects.map((e) => e.recordId).sort()).toEqual([made, under].sort());
    expect(secondOffice.effects).toEqual([]);
  });

  it('takes each claim and check-in not sent, with its photos, off the phone after 30 days', async () => {
    const office = fakeOffice();
    const { database, engineOf } = sharedPhone(office);
    const first = engineOf(PERSON);
    await first.syncOnce();
    const [receipt, selfie] = await Promise.all(
      ['bill.jpg', 'selfie.jpg'].map((name) =>
        first.addPhoto({
          purpose: name === 'bill.jpg' ? 'expense_receipt' : 'attendance_selfie',
          entityId: ENTITY,
          uri: `file:///documents/photos/${name}`,
          name,
          contentType: 'image/jpeg',
          size: 9_000,
          sha256: 'e'.repeat(64),
          takenAt: AT,
        }),
      ),
    );
    const id = officeId();
    changeDraft(first, { kind: claimKind(id), projectId: null }, () => ({
      claim: { id, entityId: ENTITY, known: false, lines: [{ receiptFileId: receipt }] },
      saved: null,
      localPhotos: [receipt],
    }));
    changeDraft(first, { kind: `check-in:${officeId()}`, projectId: null }, () => ({
      id: officeId(),
      photoId: selfie,
    }));
    const written = async () =>
      Object.keys((await database.localStorage.get<object>(draftsKey(PERSON))) ?? {}).length;
    while ((await written()) < 2) await new Promise((r) => setTimeout(r, 1));
    const left = office.now();
    await forgetRecords(database, left);
    closeDrafts(database);
    const photos = () => database.get<PhotoModel>(SYNC_TABLES.photos).query().fetchCount();
    const files: string[] = [];
    const look = (now: number) =>
      dropOldDrafts({
        database,
        now: () => now,
        signedIn: SECOND,
        files: { drop: (uri) => files.push(uri) },
      });
    await look(left + LEFT_DRAFTS_MS - 1);
    expect(await photos()).toBe(2);
    await look(left + LEFT_DRAFTS_MS);
    expect(await photos()).toBe(0);
    expect(files.sort()).toEqual([
      'file:///documents/photos/bill.jpg',
      'file:///documents/photos/selfie.jpg',
    ]);
    expect(await keptDrafts(engineOf(PERSON))).toEqual([]);
  });
});
